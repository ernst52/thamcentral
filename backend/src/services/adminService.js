import crypto from 'crypto';
import { createUserWithInvite, getAllUsers, getUserById, updateUserStatus, updateUserRole } from '../models/userModel.js';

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