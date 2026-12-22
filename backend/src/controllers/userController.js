import { fetchOwnProfile, editOwnProfile, uploadOwnAvatar, removeOwnAvatar, fetchAvatar } from '../services/userService.js';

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