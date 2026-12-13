import { createInvite } from '../services/adminService.js';

// POST
export async function conCreateInvite(req, res, next) {
    try {
        const { username, displayName, role } = req.body;
        if (!username) {
            const err = new Error('Username is required');
            err.status = 400;
            return next(err);
        }

        const { user, code, expiresAt } = await createInvite(username, displayName, role, req.user.user_id); // req.user comes from authMiddleware

        console.log(`Invite created for ${user.user_username} by admin ${req.user.user_username}`);
        res.status(201).json({
            success: true,
            data: {
                user,
                inviteCode: code, // shown ONCE, admin passes it to the member
                expiresAt
            }
        });
    } catch(err) {
        next(err)
    }
}