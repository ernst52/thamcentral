import crypto from 'crypto';
import { createUserWithInvite } from '../models/userModel.js';

const ROLES = ['MEMBER', 'CONTRIBUTOR', 'ADMIN'];
const INVITE_DAYS = 7;

export async function createInvite(username, displayName, role = 'MEMBER', adminId) {
    if (!ROLES.includes(role)) {
        const err = new Error(`Role must be one of: ${ROLES.join(', ')}`);
        err.status = 400;
        throw err;
    }

    const code = crypto.randomBytes(8).toString('hex'); // 16 random chars, impossible to guess
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);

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