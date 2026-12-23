import crypto from 'crypto';
import { createUserWithInvite, createResetCode, revokeUnusedCodes, getAllUsers, getUserById, updateUserStatus, updateUserRole } from '../models/userModel.js';
import { getAdminStats } from '../models/statsModel.js';

const ROLES = ['MEMBER', 'CONTRIBUTOR', 'ADMIN'];
const CODE_HOURS = 72; // BRL-02: invite and reset codes expire after 72 hours
const STATUSES = ['ACTIVE', 'SUSPENDED', 'REVOKED']; // PENDING only comes from createInvite

export async function createInvite(username, displayName, role = 'MEMBER', adminId) {
    if (!ROLES.includes(role)) {
        const err = new Error(`Role must be one of: ${ROLES.join(', ')}`);
        err.status = 400;
        throw err;
    }

    const code = crypto.randomBytes(8).toString('hex'); // 16 random chars, impossible to guess
    const expiresAt = new Date(Date.now() + CODE_HOURS * 60 * 60 * 1000);

    try {
        const user = await createUserWithInvite(username, displayName, role, code, expiresAt, adminId);
        return { user, code, expiresAt };
    } catch (err) {
        if (err.code === '23505') { // Postgres unique violation = username taken
            const dup = new Error('Username already exists');
            dup.status = 409;
            throw dup;
        }
        throw err;
    }
}

// GET
export async function listUsers() {
    return await getAllUsers();
}

// Dashboard numbers, grouped so the frontend can read stats.caves.live instead of one flat list
export async function fetchStats() {
    const s = await getAdminStats();
    return {
        caves: { live: s.caves_live, deleted: s.caves_deleted },
        users: {
            active: s.users_active,
            pending: s.users_pending,
            suspended: s.users_suspended,
            revoked: s.users_revoked
        },
        requests: { pending: s.requests_pending }
    };
}

// Shared checks for status + role changes
async function getTargetUser(targetId, adminId) {
    if (Number(targetId) === adminId) { // admin can't lock themselves out, so there's always at least one admin left
        const err = new Error("You can't change your own account");
        err.status = 400;
        throw err;
    }
    const user = await getUserById(targetId);
    if (!user) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }
    if (user.user_status === 'REVOKED') { // revoked is permanent
        const err = new Error('Account is revoked and cannot be changed');
        err.status = 409;
        throw err;
    }
    return user;
}

// PATCH
export async function changeUserStatus(targetId, status, adminId) {
    if (!STATUSES.includes(status)) {
        const err = new Error(`Status must be one of: ${STATUSES.join(', ')}`);
        err.status = 400;
        throw err;
    }
    const user = await getTargetUser(targetId, adminId);
    if (user.user_status === 'PENDING' && status === 'ACTIVE') { // no password yet, must activate with invite code
        const err = new Error('Pending accounts must be activated with their invite code');
        err.status = 400;
        throw err;
    }
    return await updateUserStatus(targetId, status); // FR-05.09 suspend, FR-05.10 revoke
}

export async function changeUserRole(targetId, role, adminId) {
    if (!ROLES.includes(role)) {
        const err = new Error(`Role must be one of: ${ROLES.join(', ')}`);
        err.status = 400;
        throw err;
    }
    await getTargetUser(targetId, adminId);
    return await updateUserRole(targetId, role); // FR-05.11
}

// POST
// Admin gives a member a one-time code to set a new password (FR-05.17)
export async function issueResetCode(targetId, adminId) {
    const user = await getTargetUser(targetId, adminId); // same checks: not self, exists, not revoked
    if (user.user_status !== 'ACTIVE') { // PENDING still has its invite code, SUSPENDED can't log in anyway
        const err = new Error('Reset codes can only be issued to active accounts');
        err.status = 409;
        throw err;
    }

    const code = crypto.randomBytes(8).toString('hex');
    const expiresAt = new Date(Date.now() + CODE_HOURS * 60 * 60 * 1000); // same 72h as invites (BRL-02)

    await createResetCode(user.user_id, code, expiresAt, adminId); // also revokes their old unused codes
    return { user, code, expiresAt };
}

// PATCH
// Admin cancels a code before it's used, e.g. given to the wrong person (FR-05.18)
export async function revokeUserCodes(targetId, adminId) {
    const user = await getTargetUser(targetId, adminId); // not self, exists, not revoked
    const revoked = await revokeUnusedCodes(user.user_id);
    if (revoked.length === 0) {
        const err = new Error('User has no unused codes to revoke');
        err.status = 404;
        throw err;
    }
    return { user, revoked };
}