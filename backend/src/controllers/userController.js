import { fetchOwnProfile, fetchUserProfile, editOwnProfile, uploadOwnAvatar, removeOwnAvatar, fetchAvatar, addVisit, fetchOwnVisits, removeOwnVisit, fetchOwnFavorites, addFavorite, removeFavorite } from '../services/userService.js';

// GET /api/users/me: own full profile. /api/auth/me stays the small "who am I" check for the header
export async function conGetOwnProfile(req, res, next) {
    try {
        const profile = await fetchOwnProfile(req.user.user_id); // id comes from the login cookie, never from the request

        res.status(200).json({
            success: true,
            data: profile
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/users/:username: another member's profile. The service decides what this viewer may see
export async function conGetUserProfile(req, res, next) {
    try {
        const profile = await fetchUserProfile(req.params.username, req.user);

        res.status(200).json({
            success: true,
            data: profile
        });
    } catch(err) {
        next(err)
    }
}

// PATCH /api/users/me. req.body is already checked by updateProfileSchema
export async function conUpdateOwnProfile(req, res, next) {
    try {
        const profile = await editOwnProfile(req.user.user_id, req.body);

        console.log(`User ${req.user.user_username} edited their profile: ${Object.keys(req.body).join(', ')}`); // field names only, no contact details in the logs
        res.status(200).json({
            success: true,
            data: profile
        });
    } catch(err) {
        next(err)
    }
}

// POST /api/users/me/avatar: upload or replace own avatar
export async function conUploadAvatar(req, res, next) {
    try {
        const result = await uploadOwnAvatar(req.user.user_id, req.file); // req.file comes from multer

        console.log(`User ${req.user.user_username} uploaded an avatar`);
        res.status(200).json({ // 200, not 201: it may replace an old one, there's only ever one avatar
            success: true,
            data: result // { has_avatar: true }
        });
    } catch(err) {
        next(err)
    }
}

// DELETE /api/users/me/avatar
export async function conDeleteAvatar(req, res, next) {
    try {
        const result = await removeOwnAvatar(req.user.user_id);

        console.log(`User ${req.user.user_username} deleted their avatar`);
        res.status(200).json({
            success: true,
            data: result // { has_avatar: false }
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/users/:username/avatar: the picture itself, any logged-in member
export async function conGetAvatar(req, res, next) {
    try {
        const { filePath, mime } = await fetchAvatar(req.params.username);

        res.sendFile(filePath, {
            headers: {
                'Content-Type': mime, // the type WE stored, not guessed from the file
                'Cache-Control': 'private, no-store' // same rule as cave images (BRL-01)
            }
        }, (err) => {
            if (err) { // row says there's an avatar but the file is gone from disk
                if (!res.headersSent) {
                    const notFound = new Error('Avatar not found');
                    notFound.status = 404;
                    return next(notFound);
                }
            }
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/users/me/visits: own visit log, with dates and notes
export async function conGetOwnVisits(req, res, next) {
    try {
        const visits = await fetchOwnVisits(req.user.user_id); // id comes from the login cookie, never from the request

        res.status(200).json({
            success: true,
            data: visits
        });
    } catch(err) {
        next(err)
    }
}

// POST /api/users/me/visits. req.body is already checked by createVisitSchema
export async function conCreateVisit(req, res, next) {
    try {
        const visit = await addVisit(req.user.user_id, req.body);

        console.log(`User ${req.user.user_username} logged a visit`); // no cave or date in the logs, visits are private
        res.status(201).json({
            success: true,
            data: visit
        });
    } catch(err) {
        next(err)
    }
}

// DELETE /api/users/me/visits/:id
export async function conDeleteOwnVisit(req, res, next) {
    try {
        const id = Number(req.params.id); // Number, not parseInt: parseInt("12abc") is 12 and would delete visit 12
        if (!Number.isInteger(id) || id < 1 || id > 2147483647) { // 2147483647 = biggest Postgres INT
            const err = new Error('Invalid visit id');
            err.status = 400;
            return next(err);
        }

        const result = await removeOwnVisit(req.user.user_id, id);

        console.log(`User ${req.user.user_username} deleted a visit`);
        res.status(200).json({
            success: true,
            data: result // { visit_id }
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/users/me/favorites: own favorite caves, newest first
export async function conGetOwnFavorites(req, res, next) {
    try {
        const favorites = await fetchOwnFavorites(req.user.user_id); // id comes from the login cookie, never from the request

        res.status(200).json({
            success: true,
            data: favorites
        });
    } catch(err) {
        next(err)
    }
}

// POST /api/users/me/favorites/:code  no body
export async function conAddFavorite(req, res, next) {
    try {
        const result = await addFavorite(req.user.user_id, req.params.code);

        console.log(`User ${req.user.user_username} added a favorite`); // no cave in the logs, favorites are private
        res.status(200).json({ // 200, not 201: it may already be a favorite, then nothing new is created
            success: true,
            data: result // { cave_code, is_favorite: true }
        });
    } catch(err) {
        next(err)
    }
}

// DELETE /api/users/me/favorites/:code
export async function conRemoveFavorite(req, res, next) {
    try {
        const result = await removeFavorite(req.user.user_id, req.params.code);

        console.log(`User ${req.user.user_username} removed a favorite`);
        res.status(200).json({
            success: true,
            data: result // { cave_code, is_favorite: false }
        });
    } catch(err) {
        next(err)
    }
}