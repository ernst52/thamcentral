import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { getUserByUsername, activateUserWithInvite, resetPasswordWithCode } from '../models/userModel.js';

// LOGIN
export async function login(username, password) {
    const user = await getUserByUsername(username);

    // Same message for wrong username and wrong password, so attackers can't tell which usernames exist
    const passwordOk = user && user.user_password_hash && await bcrypt.compare(password, user.user_password_hash);
    if (!passwordOk) {
        const err = new Error('Invalid username or password');
        err.status = 401;
        throw err;
    }

    // Only checked after the password is right, so status isn't revealed to guessers (FR-05.02)
    if (user.user_status !== 'ACTIVE') {
        const err = new Error(`Account is ${user.user_status.toLowerCase()}`);
        err.status = 403;
        throw err;
    }

    const token = jwt.sign(
        { id: user.user_id, role: user.user_role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    const { user_password_hash, ...safeUser } = user; // never send the hash out
    return { token, user: safeUser };
}

// ACTIVATE CODE
export async function activate(username, code, password) {
    if (password.length < 8) {
        const err = new Error('Password must be at least 8 characters');
        err.status = 400;
        throw err;
    }

    const hash = await bcrypt.hash(password, 10); // member sets their OWN password (FR-05.06)
    const user = await activateUserWithInvite(username, code, hash);

    if (!user) {
        const err = new Error('Invalid or expired invite code');
        err.status = 400;
        throw err;
    }

    return user;
}

// RESET PASSWORD WITH CODE
export async function resetPassword(username, code, password) {
    if (password.length < 8) { // same rule as activation
        const err = new Error('Password must be at least 8 characters');
        err.status = 400;
        throw err;
    }

    const hash = await bcrypt.hash(password, 10);
    const user = await resetPasswordWithCode(username, code, hash);

    if (!user) {
        const err = new Error('Invalid or expired reset code'); // one message for every bad case, like invites
        err.status = 400;
        throw err;
    }

    return user;
}