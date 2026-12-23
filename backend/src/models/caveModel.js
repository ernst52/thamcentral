// Route → Controller → Service → Model
import pool from '../config/db.js';
import { createChangelogEntry, buildCaveChanges } from './changelogModel.js';

// GET 
/* For testing
export async function getAllCaves() {
    const result = await pool.query('SELECT * FROM caves');
    return result.rows;
}
*/

export async function getCaveByParam(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage){
    // We do this since if user only filters by name and not province query will breaks because province is undefined
    const conditions = ['cave_deleted_at IS NULL']; // soft-deleted caves never show up (FR-06.03)
    const values = [];

    // NAME N CODE (FRONTEND NOTE: User can select search by code or name later)
    if (name) {
        conditions.push(`cave_name ILIKE $${values.length + 1}`) // ILIKE is case insensitive LIKE unlike WHERE. LIKE is a match
        // when you push name first, values.length is 0 so 0 + 1 = $1
        values.push(`%${name}%`) // % thingy is thing for LIKE, it works with LIKE
    }

    if (code) {
        conditions.push(`cave_code ILIKE $${values.length + 1}`)
        values.push(`%${code}%`)
    }

    // PROVINCE
    if (province) {
        conditions.push(`cave_province = $${values.length + 1}`) // then you push province, values.length is now 1 so 1 + 1 = $2
        // Can't do   conditions.push(cave_province = $2) because it's hard conded and will break when query is empty, since it expects the $1 to be fed
        // but this dynamic way It'll be $0 when nothing is fed
        values.push(province)
    }

    // LENGTH AND DEPTH (FRONTEND NOTE: Slider)
    if (length_min) {
        conditions.push(`cave_length >= $${values.length + 1}`) 
        values.push(length_min)
    }

    if (length_max) {
        conditions.push(`cave_length <= $${values.length + 1}`) 
        values.push(length_max)
    }

    if (depth_min) {
        conditions.push(`cave_depth >= $${values.length + 1}`)
        values.push(depth_min)
    }

    if (depth_max) {
        conditions.push(`cave_depth <= $${values.length + 1}`)
        values.push(depth_max)
    }

    // FILTER - for future: exploration status, tags, perspect

    // SORT (NOTE: CHANGE CAVE_ID TO CAVE_CODE WHEN REAL DATA!!!)
    const allowedSort = ['cave_length', 'cave_depth', 'cave_id'] // Whitelist on what's allowed to be sort
    const sortColumn = allowedSort.includes(sort) ? sort : 'cave_id' // Soo the sort via is thing user selected that been passed down here
    const sortDirection = order === 'desc' ? 'DESC' : 'ASC' // Same to above, user either select desc or asc and it'll just pass down here

    // QUERY
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''; // ['a', 'b', 'c'].join(' AND ')   // Output: "a AND b AND c" kidna like this

    // PAGINATION
    const limit = Math.min(Math.max(parseInt(pageSize) || 20, 1), 100); // Very important to do these, or else it return nan since it registered as string not number. Clamped 1-100: negative LIMIT crashes Postgres, huge one dumps the whole DB
    const page = Math.max(parseInt(currentPage) || 1, 1); // At least page 1, or OFFSET goes negative and Postgres crashes

    const countResult = await pool.query(`SELECT COUNT(*) FROM caves ${where}`, values)
    const totalCaves = parseInt(countResult.rows[0].count)
    
    // totalPages = getTotalPages(total);  Don't calculate totalpages here, it's frontend's job

    const entryLimit = limit // Size user can select or choose on frontend
    const entryOffset = (page - 1) * limit // Standard forumla for pagination.  page 1: skip 0, show 1-10 → (1-1) * 10 = 0 page 2: skip 10, show 11-20 → (2-1) * 10 = 10
                                                                   
    const result = await pool.query(`SELECT * FROM caves ${where} ORDER BY ${sortColumn} ${sortDirection} LIMIT ${entryLimit} OFFSET ${entryOffset}`, values);
    return { caves: result.rows, totalCaves, limit, page } // limit + page are the clamped ones, so controller doesn't redo the math
}

export async function getCaveByCode(code) {
    const result = await pool.query('SELECT * FROM caves WHERE cave_code = $1 AND cave_deleted_at IS NULL', [code]) 
    return result.rows[0];
}

// Nearby caves for the cave detail page (FR-03.06)
// Haversine: straight-line distance in km on a sphere (Earth radius 6371 km)
// Inner query works out the distance, outer query filters on it (you can't use a column alias in WHERE of the same SELECT)
export async function getNearbyCaves(caveId, lat, lng, radiusKm, limit) {
    const result = await pool.query(
        `SELECT * FROM (
            SELECT cave_code, cave_name, cave_province, cave_latitude, cave_longitude, cave_land_status,
                ROUND((
                    2 * 6371 * ASIN(LEAST(1, SQRT(
                        POWER(SIN(RADIANS(cave_latitude - $2::float8) / 2), 2) +
                        COS(RADIANS($2::float8)) * COS(RADIANS(cave_latitude)) *
                        POWER(SIN(RADIANS(cave_longitude - $3::float8) / 2), 2)
                    )))
                )::numeric, 2) AS distance_km
            FROM caves
            WHERE cave_id <> $1
              AND cave_deleted_at IS NULL
              AND cave_latitude IS NOT NULL
              AND cave_longitude IS NOT NULL
        ) nearby
        WHERE distance_km <= $4
        ORDER BY distance_km ASC
        LIMIT $5`,
        [caveId, lat, lng, radiusKm, limit]
    );
    return result.rows; // [] if nothing within range
}

// Province list for the map dropdown (FR-02). Only provinces that have at least one visible cave
export async function getProvinces() {
    const result = await pool.query(
        `SELECT DISTINCT cave_province
         FROM caves
         WHERE cave_deleted_at IS NULL
           AND cave_province IS NOT NULL
           AND cave_province <> ''
         ORDER BY cave_province ASC`
    );
    return result.rows.map(row => row.cave_province); // ["Chiang Mai", "Mae Hong Son", ...]
}

// Homepage top 10 lists (F-04). One function for both, the column decides which list
// Only these two columns are allowed: the column name goes into the SQL text, and $1 placeholders can't hold column names
const TOP_CAVE_COLUMNS = ['cave_length', 'cave_depth'];

export async function getTopCaves(column, limit) {
    if (!TOP_CAVE_COLUMNS.includes(column)) {
        throw new Error(`getTopCaves: column ${column} not allowed`); // programmer mistake, so it should stay a 500
    }

    const result = await pool.query(
        `SELECT cave_code, cave_name, cave_province, cave_length, cave_depth,
                cave_land_status, cave_difficulty
         FROM caves
         WHERE cave_deleted_at IS NULL
           AND ${column} IS NOT NULL
         ORDER BY ${column} DESC, cave_code ASC
         LIMIT $1`,
        [limit]
    );
    return result.rows; // longest/deepest first
}

// Homepage beginner recommendations (F-04). Only caves an admin put on the list, whatever their difficulty. No limit: the admin decides how many
export async function getBeginnerCaves() {
    const result = await pool.query(
        `SELECT cave_code, cave_name, cave_province, cave_length, cave_depth,
                cave_land_status, cave_difficulty, cave_beginner_recommended_at
         FROM caves
         WHERE cave_deleted_at IS NULL
           AND cave_beginner_recommended_at IS NOT NULL
         ORDER BY cave_beginner_recommended_at DESC, cave_code ASC`
    );
    return result.rows; // newest pick first, [] until an admin adds some caves
}

// Homepage "recently added" list (optional F-04 extra). A cave counts as added when it has an ADD changelog entry,
// so the 6,293 KML caves never show here, only caves added later by an admin or an approved request
// No submitter/approver names: members see this list too. Deleted caves are left out (FR-06.03)
export async function getRecentlyAddedCaves(limit) {
    const result = await pool.query(
        `SELECT c.cave_code, c.cave_name, c.cave_province, c.cave_length, c.cave_depth,
                c.cave_land_status, c.cave_difficulty,
                l.changelog_created_at AS added_at
         FROM cave_changelog l
         JOIN caves c ON c.cave_id = l.changelog_cave_id
         WHERE l.changelog_action = 'ADD'
           AND c.cave_deleted_at IS NULL
         ORDER BY l.changelog_created_at DESC, l.changelog_id DESC
         LIMIT $1`,
        [limit]
    );
    return result.rows; // newest first, [] if nothing has been added since the import
}

// Search box suggestions. Matches name OR code, best matches first:
// 0 = code typed exactly (e.g. "TT0001"), 1 = name/code STARTS with it, 2 = contains it anywhere
// Same thumbnail rule as getMapCave: admin's pick, else oldest photo, else NULL
export async function getCaveSuggestions(q, limit) {
    const result = await pool.query(
        `SELECT cave_code, cave_name, cave_length, cave_depth, cave_province,
                COALESCE(
                    cave_thumbnail_image_id,
                    (SELECT MIN(i.image_id) FROM cave_images i WHERE i.image_cave_id = caves.cave_id)
                ) AS thumbnail_image_id
         FROM caves
         WHERE cave_deleted_at IS NULL
           AND (cave_name ILIKE $1 OR cave_code ILIKE $1)
         ORDER BY
             CASE
                 WHEN cave_code ILIKE $2 THEN 0
                 WHEN cave_name ILIKE $3 OR cave_code ILIKE $3 THEN 1
                 ELSE 2
             END,
             cave_name ASC, cave_code ASC
         LIMIT $4`,
        [`%${q}%`, q, `${q}%`, limit]
    );
    return result.rows; // [] if nothing matches
}


// Admin cave list. The ONLY cave list that can show soft-deleted caves, so admins can find and restore them
// The condition goes into the SQL text, so status must be one of these keys, never raw user input
const ADMIN_CAVE_STATUS = {
    LIVE: 'cave_deleted_at IS NULL',
    DELETED: 'cave_deleted_at IS NOT NULL',
    ALL: 'TRUE'
};

export async function getAdminCaves(status, search, limit, offset) {
    if (!Object.hasOwn(ADMIN_CAVE_STATUS, status)) {
        throw new Error(`getAdminCaves: status ${status} not allowed`); // the service checks first, so this is a programmer mistake (500)
    }

    const where = `WHERE ${ADMIN_CAVE_STATUS[status]} AND (cave_name ILIKE $1 OR cave_code ILIKE $1)`;
    const pattern = `%${search}%`; // empty search = '%%', matches everything

    const [countResult, result] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS total FROM caves ${where}`, [pattern]),
        pool.query(
            `SELECT cave_code, cave_name, cave_province, cave_length, cave_depth,
                    cave_land_status, cave_difficulty, cave_beginner_recommended_at,
                    cave_updated_at, cave_deleted_at
             FROM caves
             ${where}
             ORDER BY cave_deleted_at DESC NULLS LAST, cave_code ASC
             LIMIT $2 OFFSET $3`,
            [pattern, limit, offset]
        )
    ]);
    return { caves: result.rows, totalCaves: countResult.rows[0].total }; // deleted caves first (newest delete on top), then live by code
}

export async function getMapCave(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search) {
    // We do this since if user only filters by name and not province query will breaks because province is undefined
    const conditions = ['cave_deleted_at IS NULL']; // soft-deleted caves never show up (FR-06.03)
    const values = [];

    // NAME N CODE (FRONTEND NOTE: User can select search by code or name later)
    if (name) {
        conditions.push(`cave_name ILIKE $${values.length + 1}`) // ILIKE is case insensitive LIKE unlike WHERE. LIKE is a match
        // when you push name first, values.length is 0 so 0 + 1 = $1
        values.push(`%${name}%`) // % thingy is thing for LIKE, it works with LIKE
    }

    if (code) {
        conditions.push(`cave_code ILIKE $${values.length + 1}`)
        values.push(`%${code}%`)
    }
    
    // SEARCH BOX: one text, matches name OR code (FR-02). Same $ number used twice, only one value pushed
    if (search) {
        conditions.push(`(cave_name ILIKE $${values.length + 1} OR cave_code ILIKE $${values.length + 1})`)
        values.push(`%${search}%`)
    }

    // PROVINCE
    if (province) {
        conditions.push(`cave_province = $${values.length + 1}`) // then you push province, values.length is now 1 so 1 + 1 = $2
        // Can't do   conditions.push(cave_province = $2) because it's hard conded and will break when query is empty, since it expects the $1 to be fed
        // but this dynamic way It'll be $0 when nothing is fed
        values.push(province)
    }

    // LENGTH AND DEPTH (FRONTEND NOTE: Slider)
    if (length_min) {
        conditions.push(`cave_length >= $${values.length + 1}`) 
        values.push(length_min)
    }

    if (length_max) {
        conditions.push(`cave_length <= $${values.length + 1}`) 
        values.push(length_max)
    }

    if (depth_min) {
        conditions.push(`cave_depth >= $${values.length + 1}`)
        values.push(depth_min)
    }

    if (depth_max) {
        conditions.push(`cave_depth <= $${values.length + 1}`)
        values.push(depth_max)
    }

    // FILTER - for future: exploration status, tags, perspect

    // SORT (NOTE: CHANGE CAVE_ID TO CAVE_CODE WHEN REAL DATA!!!)
    const allowedSort = ['cave_length', 'cave_depth', 'cave_id'] // Whitelist on what's allowed to be sort
    const sortColumn = allowedSort.includes(sort) ? sort : 'cave_id' // Soo the sort via is thing user selected that been passed down here
    const sortDirection = order === 'desc' ? 'DESC' : 'ASC' // Same to above, user either select desc or asc and it'll just pass down here

    // QUERY
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''; // ['a', 'b', 'c'].join(' AND ')   // Output: "a AND b AND c" kidna like this

    // thumbnail_image_id: admin's pick, else the cave's oldest photo (lowest id), else NULL → frontend default image 
    // Sent instead of the raw column, so the frontend never has to guess the fallback
    const result = await pool.query(
        `SELECT cave_code, cave_name, cave_exploration_status, cave_tags, 
            cave_locality, cave_province, cave_latitude, cave_longitude, 
            cave_depth, cave_length, cave_perspect, cave_land_status, cave_difficulty,
            COALESCE(
                cave_thumbnail_image_id,
                (SELECT MIN(i.image_id) FROM cave_images i WHERE i.image_cave_id = caves.cave_id)
            ) AS thumbnail_image_id
         FROM caves ${where} ORDER BY ${sortColumn} ${sortDirection}`,
      values
    );
    return result.rows;
}

// POST
// Columns an admin may write. Joi already blocks other keys; this list is a second guard,
// because column names go into the SQL text ($1 placeholders only work for values, not names)
const CAVE_WRITABLE_COLUMNS = [
    'cave_code', 'cave_name', 'cave_tags', 'cave_exploration_status', 'cave_locality', 'cave_province',
    'cave_synonym', 'cave_latitude', 'cave_longitude', 'cave_depth', 'cave_length', 'cave_perspect',
    'cave_airflow', 'cave_history', 'cave_position', 'cave_description', 'cave_accessibility',
    'cave_geo_hydro', 'cave_land_status', 'cave_land_status_note', 'cave_difficulty', 'cave_risk',
    'cave_condition', 'cave_required_skills'
];

// Admin adds a cave (FR-06.01). cave = validated req.body, only the fields the admin sent
export async function createCave(cave, db = pool) {
    const columns = Object.keys(cave).filter(col => CAVE_WRITABLE_COLUMNS.includes(col));
    const values = columns.map(col => cave[col]);
    const placeholders = columns.map((col, i) => `$${i + 1}`); // ['$1', '$2', ...]

    const result = await db.query(
        `INSERT INTO caves (${columns.join(', ')})
         VALUES (${placeholders.join(', ')})
         RETURNING *`,
        values
    );
    return result.rows[0];
}

// PATCH
// Admin edits a cave (FR-06.02). fields = validated req.body, only the fields the admin is changing
export async function updateCave(code, fields, db = pool) {
    const columns = Object.keys(fields).filter(col => CAVE_WRITABLE_COLUMNS.includes(col) && col !== 'cave_code'); // code never changes
    const values = columns.map(col => fields[col]);
    const setClause = columns.map((col, i) => `${col} = $${i + 1}`); // ['cave_name = $1', 'cave_risk = $2', ...]

    values.push(code); // code is the last value, so its number is values.length

    const result = await db.query(
        `UPDATE caves
         SET ${setClause.join(', ')}
         WHERE cave_code = $${values.length} AND cave_deleted_at IS NULL
         RETURNING *`,
        values
    );
    return result.rows[0]; // undefined = no such cave, or soft deleted
}

// DELETE (soft)
// Admin removes a cave (FR-06.03). Row stays in the DB, just hidden everywhere
export async function softDeleteCave(code, db = pool) {
    const result = await db.query(
        `UPDATE caves
         SET cave_deleted_at = NOW()
         WHERE cave_code = $1 AND cave_deleted_at IS NULL
         RETURNING cave_id, cave_code, cave_name, cave_deleted_at`,
        [code]
    );
    return result.rows[0]; // undefined = no such cave, or already deleted
}

// CHANGELOG-LOGGED ADMIN CHANGES (FR-06.08)
// Runs work(client) between BEGIN and COMMIT. Any error, or work returning undefined (= "not found"), rolls everything back
async function inTransaction(work) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query(result === undefined ? 'ROLLBACK' : 'COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

// Admin edits a cave directly (FR-06.02) + changelog. No request, so no approver: the admin is the submitter
export async function updateCaveLogged(code, fields, adminId) {
    return await inTransaction(async (client) => {
        // Lock the cave and keep its old values, so nobody can change it between this read and the update
        const oldResult = await client.query(
            `SELECT * FROM caves
             WHERE cave_code = $1 AND cave_deleted_at IS NULL
             FOR UPDATE`,
            [code]
        );
        const oldCave = oldResult.rows[0];
        if (!oldCave) return undefined; // no such cave, or soft deleted

        const cave = await updateCave(code, fields, client);

        const changes = buildCaveChanges(oldCave, cave);
        if (Object.keys(changes).length > 0) { // saving the same values again isn't worth a history row
            await createChangelogEntry({ caveId: cave.cave_id, action: 'EDIT', changes, submittedBy: adminId }, client);
        }
        return cave;
    });
}

// Admin adds a cave directly (FR-06.01) + changelog. Every filled-in field shows as old: null
export async function createCaveLogged(cave, adminId) {
    return await inTransaction(async (client) => {
        const created = await createCave(cave, client); // a taken cave_code throws 23505 here → rollback, no changelog row
        await createChangelogEntry({
            caveId: created.cave_id,
            action: 'ADD',
            changes: buildCaveChanges(null, created),
            submittedBy: adminId
        }, client);
        return created;
    });
}

// Admin soft-deletes a cave directly (FR-06.03) + changelog. No field changes, the DELETE action says it all
export async function softDeleteCaveLogged(code, adminId) {
    return await inTransaction(async (client) => {
        const cave = await softDeleteCave(code, client);
        if (!cave) return undefined; // no such cave, or already deleted → rollback, no changelog row

        await createChangelogEntry({ caveId: cave.cave_id, action: 'DELETE', submittedBy: adminId }, client);
        return cave;
    });
}

// Admin brings a soft-deleted cave back + changelog. Photos, map, visits and favorites never left the DB, so they come back with it
export async function restoreCaveLogged(code, adminId) {
    return await inTransaction(async (client) => {
        const result = await client.query(
            `UPDATE caves
             SET cave_deleted_at = NULL
             WHERE cave_code = $1 AND cave_deleted_at IS NOT NULL
             RETURNING cave_id, cave_code, cave_name, cave_deleted_at`,
            [code]
        );
        const cave = result.rows[0];
        if (!cave) return undefined; // no such cave, or not deleted → rollback, no changelog row

        await createChangelogEntry({ caveId: cave.cave_id, action: 'RESTORE', submittedBy: adminId }, client);
        return cave;
    });
}

// CAVE MAP (FR-06.04)
// Sets or replaces a cave's map in ONE query and hands back the OLD filename so the service can delete the old file
// Inner SELECT ... FOR UPDATE grabs the old value and locks the row, so two uploads at once can't lose a file
export async function setCaveMap(code, filename, mime, size, sourceUrl, uploadedBy) {
    const result = await pool.query(
        `UPDATE caves c
         SET cave_map_filename = $2,
             cave_map_mime = $3,
             cave_map_size = $4,
             cave_map_source_url = $5,
             cave_map_uploaded_by = $6,
             cave_map_uploaded_at = NOW()
         FROM (
             SELECT cave_id, cave_map_filename AS old_filename
             FROM caves
             WHERE cave_code = $1 AND cave_deleted_at IS NULL
             FOR UPDATE
         ) old
         WHERE c.cave_id = old.cave_id
         RETURNING c.cave_code, c.cave_map_mime, c.cave_map_size, c.cave_map_source_url,
                   c.cave_map_uploaded_at, old.old_filename`,
        [code, filename, mime, size, sourceUrl, uploadedBy]
    );
    return result.rows[0]; // undefined = no such cave or soft deleted; old_filename NULL = it had no map before
}

// For serving the map file. Only live caves that actually have a map
export async function getCaveMap(code) {
    const result = await pool.query(
        `SELECT cave_map_filename, cave_map_mime
         FROM caves
         WHERE cave_code = $1
           AND cave_deleted_at IS NULL
           AND cave_map_filename IS NOT NULL`,
        [code]
    );
    return result.rows[0]; // undefined = no cave, soft deleted, or no map → all 404
}

// Admin removes a map. Same trick as setCaveMap: clear the columns, hand back the old filename to delete from disk
export async function clearCaveMap(code) {
    const result = await pool.query(
        `UPDATE caves c
         SET cave_map_filename = NULL,
             cave_map_mime = NULL,
             cave_map_size = NULL,
             cave_map_source_url = NULL,
             cave_map_uploaded_by = NULL,
             cave_map_uploaded_at = NULL
         FROM (
             SELECT cave_id, cave_map_filename AS old_filename
             FROM caves
             WHERE cave_code = $1
               AND cave_deleted_at IS NULL
               AND cave_map_filename IS NOT NULL
             FOR UPDATE
         ) old
         WHERE c.cave_id = old.cave_id
         RETURNING c.cave_code, old.old_filename`,
        [code]
    );
    return result.rows[0]; // undefined = no cave, soft deleted, or nothing to remove → 404
}

// CAVE THUMBNAIL 
// Admin picks the cover photo. imageId null = clear it, queries then fall back to the oldest photo
// EXISTS makes sure the photo belongs to THIS cave; the FK alone would accept any cave's photo
export async function setCaveThumbnail(code, imageId) {
    const result = await pool.query(
        `UPDATE caves c
         SET cave_thumbnail_image_id = $2::int
         WHERE c.cave_code = $1
           AND c.cave_deleted_at IS NULL
           AND (
               $2::int IS NULL
               OR EXISTS (
                   SELECT 1 FROM cave_images i
                   WHERE i.image_id = $2::int AND i.image_cave_id = c.cave_id
               )
           )
         RETURNING c.cave_code, c.cave_thumbnail_image_id`,
        [code, imageId]
    );
    return result.rows[0]; // undefined = no such cave / soft deleted, OR the photo isn't this cave's
}


// BEGINNER RECOMMENDATIONS
// Admin puts a cave on the homepage beginner list (true) or takes it off (false). Nothing gets on the list automatically
// COALESCE keeps the first date, so adding a cave that's already on the list doesn't move it back to the top
export async function setBeginnerRecommended(code, recommended) {
    const result = await pool.query(
        `UPDATE caves
         SET cave_beginner_recommended_at = CASE
             WHEN $2::boolean THEN COALESCE(cave_beginner_recommended_at, NOW())
             ELSE NULL
         END
         WHERE cave_code = $1 AND cave_deleted_at IS NULL
         RETURNING cave_code, cave_name, cave_beginner_recommended_at`,
        [code, recommended]
    );
    return result.rows[0]; // undefined = no such cave, or soft deleted
}
