import { getUserProfile, updateUserProfile } from '../models/userModel.js';

// GET /api/users/me: the owner sees everything on their own profile, public or not
export async function fetchOwnProfile(userId) {
    const profile = await getUserProfile(userId);
    if (!profile) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }
    return profile;
}

// PATCH /api/users/me. fields = validated req.body, only the fields being changed
export async function editOwnProfile(userId, fields) {
    const profile = await updateUserProfile(userId, fields);
    if (!profile) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }
    return profile;
}