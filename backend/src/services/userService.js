import fs from 'fs/promises';
import path from 'path';
import { getUserProfile, updateUserProfile, setUserAvatar, getUserAvatar } from '../models/userModel.js';
import { AVATAR_DIR } from '../middleware/upload.js';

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

// AVATAR
// Old picture is unreachable once the DB row changes, so a failed delete is only logged, the user's request still worked
async function deleteAvatarFile(filename) {
    await fs.unlink(path.join(AVATAR_DIR, filename))
        .catch(err => console.error(`Could not delete avatar ${filename}: ${err.message}`));
}

// POST: upload, or replace the current one. file = req.file from multer, already on disk
export async function uploadOwnAvatar(userId, file) {
    if (!file) {
        const err = new Error('Avatar file is required (form-data field "avatar")');
        err.status = 400;
        throw err;
    }

    let saved;
    try {
        saved = await setUserAvatar(userId, file.filename, file.mimetype);
    } catch (err) {
        await deleteAvatarFile(file.filename); // DB failed → no orphan file
        throw err;
    }

    if (!saved) {
        await deleteAvatarFile(file.filename);
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }

    if (saved.old_filename) await deleteAvatarFile(saved.old_filename); // replaced an old one
    return { has_avatar: true }; // never send filenames to the client
}

// DELETE: back to the frontend's default picture
export async function removeOwnAvatar(userId) {
    const saved = await setUserAvatar(userId, null, null);
    if (!saved?.old_filename) {
        const err = new Error('No avatar to delete');
        err.status = 404;
        throw err;
    }

    await deleteAvatarFile(saved.old_filename);
    return { has_avatar: false };
}

// GET: where the file is + its type, for sendFile. Private profiles too: other members always see name + avatar
export async function fetchAvatar(username) {
    const avatar = await getUserAvatar(username);
    if (!avatar) { // no such user OR no avatar, same answer either way
        const err = new Error('Avatar not found');
        err.status = 404;
        throw err;
    }
    return {
        filePath: path.join(AVATAR_DIR, avatar.user_avatar_filename),
        mime: avatar.user_avatar_mime
    };
}