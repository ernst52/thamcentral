import fs from 'fs/promises';
import path from 'path';
import { getUserProfile, getUserProfileByUsername, updateUserProfile, setUserAvatar, getUserAvatar } from '../models/userModel.js';
import { AVATAR_DIR } from '../middleware/upload.js';
import { createVisit, getVisitsByUserId, deleteVisit, getVisitStatsByUserId } from '../models/visitModel.js';
import { createFavorite, deleteFavorite, getFavoritesByUserId } from '../models/favoriteModel.js';
import { fetchCaveByCode } from './caveService.js';

// GET /api/users/me: the owner sees everything on their own profile, public or not
export async function fetchOwnProfile(userId) {
    const profile = await getUserProfile(userId);
    if (!profile) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }
    return { ...profile, visit_stats: await getVisitStatsByUserId(userId) }; // { total_visits, total_caves }
}

// PATCH /api/users/me. fields = validated req.body, only the fields being changed
export async function editOwnProfile(userId, fields) {
    const profile = await updateUserProfile(userId, fields);
    if (!profile) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }
    return { ...profile, visit_stats: await getVisitStatsByUserId(userId) }; // same shape as GET, so the frontend can use either response
}

// GET /api/users/:username: someone's profile page. viewer = req.user, what they get depends on who they are
// Owner + admin: everything. Others: the full profile if it's public, only name + avatar if it's private
// Never includes visit dates, notes or favorites, not even for an admin: those are only under /me
export async function fetchUserProfile(username, viewer) {
    const profile = await getUserProfileByUsername(username);
    const isAdmin = viewer.user_role === 'ADMIN';

    // Pending/suspended/revoked accounts look like they don't exist, so members can't tell someone was suspended
    if (!profile || (profile.user_status !== 'ACTIVE' && !isAdmin)) {
        const err = new Error('User not found');
        err.status = 404;
        throw err;
    }

    const isOwner = viewer.user_id === profile.user_id;

    // Fields are listed one by one, not removed from the full profile, so a column added later can't leak by accident
    const basic = {
        user_username: profile.user_username, // the frontend needs it for the avatar URL
        user_display_name: profile.user_display_name,
        user_is_public: profile.user_is_public, // false = frontend shows "this profile is private"
        has_avatar: profile.has_avatar
    };
    if (!profile.user_is_public && !isOwner && !isAdmin) return basic;

    const full = {
        ...basic,
        user_role: profile.user_role,
        user_bio: profile.user_bio,
        user_contacts: profile.user_contacts,
        user_created_at: profile.user_created_at,
        visit_stats: await getVisitStatsByUserId(profile.user_id) // { total_visits, total_caves }, numbers only
    };

    // Admin extras: the id for the /api/admin/users/:id routes, and the status
    return isAdmin ? { ...full, user_id: profile.user_id, user_status: profile.user_status } : full;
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

// VISITS

// GET: own visits only, there is no way to ask for someone else's (dates and notes are private)
export async function fetchOwnVisits(userId) {
    return await getVisitsByUserId(userId); // [] if none yet, not an error
}

// POST: log a visit to a cave (FR-08.01). visit = validated req.body
export async function addVisit(userId, visit) {
    const cave = await fetchCaveByCode(visit.cave_code); // 404 if wrong code or soft deleted
    const saved = await createVisit(userId, cave.cave_id, visit.visit_date, visit.visit_note || null); // '' or missing → NULL

    return { ...saved, cave_code: cave.cave_code, cave_name: cave.cave_name }; // so the frontend can show it without another request
}

// DELETE: own visits only (FR-08.03)
export async function removeOwnVisit(userId, visitId) {
    const deleted = await deleteVisit(visitId, userId);
    if (!deleted) { // no such visit OR someone else's, same answer so nobody can probe which ids exist
        const err = new Error('Visit not found');
        err.status = 404;
        throw err;
    }
    return deleted; // { visit_id }
}

// FAVORITES

// GET: own favorites only, there is no way to ask for someone else's (FR-08.02)
export async function fetchOwnFavorites(userId) {
    return await getFavoritesByUserId(userId); // [] if none yet, not an error
}

// POST: safe to repeat, an existing favorite just stays
export async function addFavorite(userId, code) {
    const cave = await fetchCaveByCode(code); // 404 if wrong code or soft deleted
    await createFavorite(userId, cave.cave_id);
    return { cave_code: cave.cave_code, is_favorite: true };
}

// DELETE: safe to repeat too, removing a cave that isn't a favorite still ends as "not a favorite"
export async function removeFavorite(userId, code) {
    const cave = await fetchCaveByCode(code);
    await deleteFavorite(userId, cave.cave_id);
    return { cave_code: cave.cave_code, is_favorite: false };
}