// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
export async function getUserByUsername(username) {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_password_hash, user_role, user_status
         FROM users WHERE user_username = $1`,
        [username]
    );
    return result.rows[0]; // undefined if not found
}

export async function getUserById(id) {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_role, user_status
         FROM users WHERE user_id = $1`,
        [id]
    );
    return result.rows[0]; // undefined if not found
}

export async function getAllUsers() {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_role, user_status, user_created_at
         FROM users
         ORDER BY user_created_at DESC`
    );
    return result.rows; // newest first, no password hashes
}

// Full profile for the owner's own page. Separate from getUserById, which runs on every request and should stay small
export async function getUserProfile(id) {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_role, user_bio, user_is_public, user_contacts, user_created_at, user_avatar_filename IS NOT NULL AS has_avatar
         FROM users WHERE user_id = $1`,
        [id]
    );
    return result.rows[0]; // undefined if not found
}

// Someone else's profile page, looked up by username. Returns everything, INCLUDING private fields:
// the service must remove what the viewer isn't allowed to see before sending it
export async function getUserProfileByUsername(username) {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_role, user_status, user_bio, user_is_public, user_contacts, user_created_at, user_avatar_filename IS NOT NULL AS has_avatar
         FROM users WHERE user_username = $1`,
        [username]
    );
    return result.rows[0]; // undefined if not found
}

// POST
// User + invite in ONE transaction: if the invite insert fails, the user isn't left behind half-made
export async function createUserWithInvite(username, displayName, role, code, expiresAt, createdBy) {
    const client = await pool.connect(); // transaction needs one dedicated connection, not the pool
    try {
        await client.query('BEGIN');

        const userResult = await client.query(
            `INSERT INTO users (user_username, user_display_name, user_role, user_status)
             VALUES ($1, $2, $3, 'PENDING')
             RETURNING user_id, user_username, user_display_name, user_role, user_status`,
            [username, displayName, role]
        );
        const user = userResult.rows[0];

        await client.query(
            `INSERT INTO invite_codes (invite_code, invite_user_id, invite_created_by, invite_expires_at)
             VALUES ($1, $2, $3, $4)`,
            [code, user.user_id, createdBy, expiresAt]
        );

        await client.query('COMMIT');
        return user;
    } catch (err) {
        await client.query('ROLLBACK'); // undo the user insert too
        throw err;
    } finally {
        client.release(); // give connection back to pool, ALWAYS
    }
}

// Reset code for an existing user (FR-05.17): revoke their old unused codes, then add the new one, in ONE transaction
export async function createResetCode(userId, code, expiresAt, createdBy) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Only one working code per user at a time: any unused, unrevoked code is cancelled first
        await client.query(
            `UPDATE invite_codes SET invite_revoked_at = NOW()
             WHERE invite_user_id = $1
               AND invite_used_at IS NULL
               AND invite_revoked_at IS NULL`,
            [userId]
        );

        const result = await client.query(
            `INSERT INTO invite_codes (invite_code, invite_user_id, invite_created_by, invite_expires_at, invite_type)
             VALUES ($1, $2, $3, $4, 'RESET')
             RETURNING invite_id, invite_type, invite_expires_at`,
            [code, userId, createdBy, expiresAt]
        );

        await client.query('COMMIT');
        return result.rows[0];
    } catch (err) {
        await client.query('ROLLBACK'); // old codes stay valid if the insert fails
        throw err;
    } finally {
        client.release();
    }
}

// PATCH
// Check code + set password + mark code used, all in ONE transaction (FR-05.05–07)
export async function activateUserWithInvite(username, code, passwordHash) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // FOR UPDATE locks this invite row, so two people using the same code at the same time can't both succeed
        const inviteResult = await client.query(
            `SELECT i.invite_id, i.invite_user_id
             FROM invite_codes i
             JOIN users u ON u.user_id = i.invite_user_id
             WHERE i.invite_code = $1
               AND u.user_username = $2              -- code must belong to THIS username (UC-09)
               AND i.invite_type = 'INVITE'          -- reset codes can't activate new accounts
               AND i.invite_used_at IS NULL
               AND i.invite_revoked_at IS NULL       -- admin revoked it (BRL-02)
               AND i.invite_expires_at > NOW()
               AND u.user_status = 'PENDING'
             FOR UPDATE OF i`,
            [code, username]
        );
        const invite = inviteResult.rows[0];
        if (!invite) {
            await client.query('ROLLBACK');
            return undefined; // invalid, used, or expired
        }

        const userResult = await client.query(
            `UPDATE users SET user_password_hash = $1, user_status = 'ACTIVE'
             WHERE user_id = $2
             RETURNING user_id, user_username, user_display_name, user_role, user_status`,
            [passwordHash, invite.invite_user_id]
        );

        await client.query(
            `UPDATE invite_codes SET invite_used_at = NOW() WHERE invite_id = $1`, // single-use (FR-05.07)
            [invite.invite_id]
        );

        await client.query('COMMIT');
        return userResult.rows[0];
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

// Check reset code + set new password + mark code used, all in ONE transaction (FR-05.17)
export async function resetPasswordWithCode(username, code, passwordHash) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const codeResult = await client.query(
            `SELECT i.invite_id, i.invite_user_id
             FROM invite_codes i
             JOIN users u ON u.user_id = i.invite_user_id
             WHERE i.invite_code = $1
               AND u.user_username = $2
               AND i.invite_type = 'RESET'           -- invite codes can't reset passwords
               AND i.invite_used_at IS NULL
               AND i.invite_revoked_at IS NULL
               AND i.invite_expires_at > NOW()
               AND u.user_status = 'ACTIVE'          -- suspended/revoked mid-way = code stops working
             FOR UPDATE OF i`,
            [code, username]
        );
        const resetCode = codeResult.rows[0];
        if (!resetCode) {
            await client.query('ROLLBACK');
            return undefined; // invalid, used, revoked, or expired
        }

        const userResult = await client.query(
            `UPDATE users SET user_password_hash = $1
             WHERE user_id = $2
             RETURNING user_id, user_username, user_display_name, user_role, user_status`,
            [passwordHash, resetCode.invite_user_id]
        );

        await client.query(
            `UPDATE invite_codes SET invite_used_at = NOW() WHERE invite_id = $1`, // single-use
            [resetCode.invite_id]
        );

        await client.query('COMMIT');
        return userResult.rows[0];
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

// PATCH
export async function updateUserStatus(id, status) {
    const result = await pool.query(
        `UPDATE users SET user_status = $1
         WHERE user_id = $2
         RETURNING user_id, user_username, user_display_name, user_role, user_status`,
        [status, id]
    );
    return result.rows[0]; // undefined if user not found
}

export async function updateUserRole(id, role) {
    const result = await pool.query(
        `UPDATE users SET user_role = $1
         WHERE user_id = $2
         RETURNING user_id, user_username, user_display_name, user_role, user_status`,
        [role, id]
    );
    return result.rows[0]; // undefined if user not found
}

// Admin revoke (FR-05.18): cancel every unused, unrevoked code this user holds (invite or reset)
export async function revokeUnusedCodes(userId) {
    const result = await pool.query(
        `UPDATE invite_codes SET invite_revoked_at = NOW()
         WHERE invite_user_id = $1
           AND invite_used_at IS NULL
           AND invite_revoked_at IS NULL
         RETURNING invite_id, invite_type`,
        [userId]
    );
    return result.rows; // empty array = nothing to revoke
}

// Only these can be changed by the user. Username, role and status are left out on purpose
const PROFILE_WRITABLE_COLUMNS = ['user_display_name', 'user_bio', 'user_is_public', 'user_contacts'];

// User edits their own profile. fields = validated req.body, only the fields they are changing
export async function updateUserProfile(id, fields) {
    const columns = Object.keys(fields).filter(col => PROFILE_WRITABLE_COLUMNS.includes(col));
    const values = columns.map(col =>
        col === 'user_contacts' ? JSON.stringify(fields[col]) : fields[col] // pg turns a JS array into a Postgres array, JSONB needs a JSON string
    );
    const setClause = columns.map((col, i) => `${col} = $${i + 1}`); // ['user_bio = $1', 'user_is_public = $2', ...]

    values.push(id); // id is the last value, so its number is values.length

    const result = await pool.query(
        `UPDATE users
         SET ${setClause.join(', ')}
         WHERE user_id = $${values.length}
         RETURNING user_id, user_username, user_display_name, user_role, user_bio, user_is_public, user_contacts, user_created_at, user_avatar_filename IS NOT NULL AS has_avatar`,
        values
    );
    return result.rows[0]; // undefined if user not found
}

// AVATAR
// Sets, replaces or clears (filename + mime = null) a user's avatar, and hands back the OLD filename so the service can delete the old file
// Same trick as setCaveMap: FOR UPDATE locks the row, so two uploads at once can't lose a file
export async function setUserAvatar(id, filename, mime) {
    const result = await pool.query(
        `UPDATE users u
         SET user_avatar_filename = $2,
             user_avatar_mime = $3
         FROM (
             SELECT user_id, user_avatar_filename AS old_filename
             FROM users
             WHERE user_id = $1
             FOR UPDATE
         ) old
         WHERE u.user_id = old.user_id
         RETURNING u.user_id, old.old_filename`,
        [id, filename, mime]
    );
    return result.rows[0]; // undefined = no such user; old_filename NULL = no avatar before
}

// For serving the avatar file. By username, because profile pages use usernames
export async function getUserAvatar(username) {
    const result = await pool.query(
        `SELECT user_avatar_filename, user_avatar_mime
         FROM users
         WHERE user_username = $1
           AND user_avatar_filename IS NOT NULL`,
        [username]
    );
    return result.rows[0]; // undefined = no user or no avatar → both 404
}