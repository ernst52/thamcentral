import { fetchOwnProfile, editOwnProfile } from '../services/userService.js';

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