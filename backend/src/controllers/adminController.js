import { createInvite, listUsers, changeUserStatus, changeUserRole, issueResetCode, revokeUserCodes, fetchStats } from '../services/adminService.js';
import { addCaveImage, removeCaveImage, addCave, editCave, removeCave, uploadMap, removeMap, setThumbnail, changeBeginnerRecommendation, fetchAdminCaves, restoreCave } from '../services/caveService.js';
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

// GET /api/admin/stats  numbers for the dashboard
export async function conGetStats(req, res, next) {
    try {
        const stats = await fetchStats();
        res.status(200).json({
            success: true,
            data: stats // { caves, users, requests }
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/admin/caves?status=LIVE|DELETED|ALL&search=&pageSize=&currentPage=
export async function conListAdminCaves(req, res, next) {
    try {
        const { status, search, pageSize, currentPage } = req.query;
        const { caves, totalCaves, limit, page } = await fetchAdminCaves(status, search, pageSize, currentPage);

        res.status(200).json({
            success: true,
            data: caves, // cave_deleted_at is null for live caves
            page: page, // the real page used, not whatever the user typed
            totalCaves: totalCaves,
            totalPages: Math.ceil(totalCaves / limit)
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

// POST CAVE (FR-06.01). req.body is already cleaned by validate(createCaveSchema)
export async function conCreateCave(req, res, next) {
    try {
        const cave = await addCave(req.body, req.user.user_id); // who did it, for the changelog (FR-06.08)

        console.log(`Admin ${req.user.user_username} added cave ${cave.cave_code}`);
        res.status(201).json({
            success: true,
            data: cave
        });
    } catch(err) {
        next(err)
    }
}

// PATCH CAVE (FR-06.02). req.body is already cleaned by validate(updateCaveSchema)
export async function conUpdateCave(req, res, next) {
    try {
        const cave = await editCave(req.params.code, req.body, req.user.user_id);

        console.log(`Admin ${req.user.user_username} edited cave ${cave.cave_code}: ${Object.keys(req.body).join(', ')}`);
        res.status(200).json({
            success: true,
            data: cave
        });
    } catch(err) {
        next(err)
    }
}

// DELETE CAVE (FR-06.03). Soft delete: row stays, cave_deleted_at is set
export async function conDeleteCave(req, res, next) {
    try {
        const cave = await removeCave(req.params.code, req.user.user_id);

        console.log(`Admin ${req.user.user_username} soft-deleted cave ${cave.cave_code}`);
        res.status(200).json({
            success: true,
            data: cave // cave_id, cave_code, cave_name, cave_deleted_at
        });
    } catch(err) {
        next(err)
    }
}

// PATCH /api/admin/caves/:code/restore  no body, brings a soft-deleted cave back
export async function conRestoreCave(req, res, next) {
    try {
        const cave = await restoreCave(req.params.code, req.user.user_id);

        console.log(`Admin ${req.user.user_username} restored cave ${cave.cave_code}`);
        res.status(200).json({
            success: true,
            data: cave // cave_deleted_at is null now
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

// POST UPLOAD / REPLACE CAVE MAP (FR-06.04)
export async function conUploadCaveMap(req, res, next) {
    try {
        const map = await uploadMap(req.params.code, req.file, req.user.user_id); // req.file comes from multer

        console.log(`Admin ${req.user.user_username} uploaded map for cave ${map.cave_code}`);
        res.status(201).json({
            success: true,
            data: map // cave_code, mime, size, source_url (null), uploaded_at, no filename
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

// DELETE CAVE MAP (FR-06.04). Hard delete: columns cleared + file removed, cave stays
export async function conDeleteCaveMap(req, res, next) {
    try {
        const result = await removeMap(req.params.code);

        console.log(`Admin ${req.user.user_username} deleted map of cave ${result.cave_code}`);
        res.status(200).json({
            success: true,
            data: result // { cave_code }
        });
    } catch(err) {
        next(err)
    }
}

// PATCH /api/admin/caves/:code/thumbnail  body { image_id: 12 } or { image_id: null } 
export async function conSetCaveThumbnail(req, res, next) {
    try {
        const imageId = req.body?.image_id; // ?. : no JSON body at all → undefined → service says 400, no crash
        const result = await setThumbnail(req.params.code, imageId);

        console.log(`Admin ${req.user.user_username} set thumbnail of cave ${result.cave_code} to ${result.cave_thumbnail_image_id ?? 'auto'}`);
        res.status(200).json({
            success: true,
            data: result // { cave_code, cave_thumbnail_image_id }
        });
    } catch(err) {
        next(err)
    }
}


// POST /api/admin/caves/:code/recommendation  no body, puts the cave on the homepage beginner list
export async function conAddBeginnerRecommendation(req, res, next) {
    try {
        const cave = await changeBeginnerRecommendation(req.params.code, true);

        console.log(`Admin ${req.user.user_username} added cave ${cave.cave_code} to beginner recommendations`);
        res.status(200).json({
            success: true,
            data: cave // { cave_code, cave_name, cave_beginner_recommended_at }
        });
    } catch(err) {
        next(err)
    }
}

// DELETE /api/admin/caves/:code/recommendation  takes the cave off the list, the cave itself stays
export async function conRemoveBeginnerRecommendation(req, res, next) {
    try {
        const cave = await changeBeginnerRecommendation(req.params.code, false);

        console.log(`Admin ${req.user.user_username} removed cave ${cave.cave_code} from beginner recommendations`);
        res.status(200).json({
            success: true,
            data: cave // cave_beginner_recommended_at is null now
        });
    } catch(err) {
        next(err)
    }
}