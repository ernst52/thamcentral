import { createInvite, listUsers, changeUserStatus, changeUserRole, issueResetCode, revokeUserCodes } from '../services/adminService.js';
import { addCaveImage, removeCaveImage } from '../services/caveService.js';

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

export async function conIssueResetCode(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) {
            const err = new Error('Invalid user id');
            err.status = 400;
            return next(err);
        }

        const { user, code, expiresAt } = await issueResetCode(id, req.user.user_id);

        console.log(`Reset code issued for ${user.user_username} by admin ${req.user.user_username}`);
        res.status(201).json({
            success: true,
            data: {
                username: user.user_username,
                resetCode: code, // shown ONCE, admin passes it to the member
                expiresAt
            }
        });
    } catch(err) {
        next(err)
    }
}

// GET
export async function conListUsers(req, res, next) {
    try {
        const users = await listUsers();
        res.status(200).json({
            success: true,
            data: users
        });
    } catch(err) {
        next(err)
    }
}

// PATCH
export async function conUpdateStatus(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) { // "abc" would crash Postgres with a 500, catch it here as 400
            const err = new Error('Invalid user id');
            err.status = 400;
            return next(err);
        }

        const user = await changeUserStatus(id, req.body.status, req.user.user_id);

        console.log(`Admin ${req.user.user_username} set ${user.user_username} to ${user.user_status}`);
        res.status(200).json({
            success: true,
            data: user
        });
    } catch(err) {
        next(err)
    }
}

export async function conUpdateRole(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) {
            const err = new Error('Invalid user id');
            err.status = 400;
            return next(err);
        }

        const user = await changeUserRole(id, req.body.role, req.user.user_id);

        console.log(`Admin ${req.user.user_username} set ${user.user_username} role to ${user.user_role}`);
        res.status(200).json({
            success: true,
            data: user
        });
    } catch(err) {
        next(err)
    }
}

export async function conRevokeCodes(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) {
            const err = new Error('Invalid user id');
            err.status = 400;
            return next(err);
        }

        const { user, revoked } = await revokeUserCodes(id, req.user.user_id);

        console.log(`Admin ${req.user.user_username} revoked ${revoked.length} code(s) for ${user.user_username}`);
        res.status(200).json({
            success: true,
            data: {
                username: user.user_username,
                revoked // [{ invite_id, invite_type }], never the code itself
            }
        });
    } catch(err) {
        next(err)
    }
}

// POST UPLOAD CAVE IMAGE
export async function conUploadCaveImage(req, res, next) {
    try {
        const image = await addCaveImage(req.params.code, req.file, req.user.user_id); // req.file comes from multer

        console.log(`Admin ${req.user.user_username} uploaded image ${image.image_id} for cave ${req.params.code}`);
        res.status(201).json({
            success: true,
            data: image // image_id, cave id, mime, size, created_at, no filename
        });
    } catch(err) {
        next(err)
    }
}

// DELETE
export async function conDeleteCaveImage(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) {
            const err = new Error('Invalid image id');
            err.status = 400;
            return next(err);
        }

        const image = await removeCaveImage(id);

        console.log(`Admin ${req.user.user_username} deleted image ${image.image_id}`);
        res.status(200).json({
            success: true,
            data: image
        });
    } catch(err) {
        next(err)
    }
}