import { submitChangeRequest, addRequestImage, fetchRequestImage, fetchChangeRequests, fetchChangeRequestDetail, rejectRequest, approveRequest } from '../services/changeRequestService.js';

// POST CHANGE REQUEST (FR-06.05, .07). req.body is already cleaned by validate(changeRequestSchema)
export async function conSubmitChangeRequest(req, res, next) {
    try {
        const request = await submitChangeRequest(req.body, req.user.user_id); // submitter comes from the login, never from the body

        console.log(`Contributor ${req.user.user_username} submitted ${request.request_type} request ${request.request_id}`);
        res.status(201).json({
            success: true,
            data: request // request_status is always PENDING here
        });
    } catch(err) {
        next(err)
    }
}

// POST REQUEST IMAGE (FR-06.06). One photo per call, only on the contributor's own pending request
export async function conUploadRequestImage(req, res, next) {
    try {
        const image = await addRequestImage(req.requestId, req.file, req.user.user_id); // req.file comes from multer

        console.log(`Contributor ${req.user.user_username} added image ${image.request_image_id} to request ${req.requestId}`);
        res.status(201).json({
            success: true,
            data: image // ids, mime, size, created_at, no filename
        });
    } catch(err) {
        next(err)
    }
}

// Runs BEFORE multer, so a bad id like "abc" is refused before any file is written to disk
export function checkRequestId(req, res, next) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) { // 2147483647 = biggest Postgres INT
        const err = new Error('Invalid request id');
        err.status = 400;
        return next(err);
    }
    req.requestId = id;
    next();
}

// GET REQUEST IMAGE: private, submitter and admins only (FR-06.06, NFR-07)
export async function conGetRequestImage(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) {
            const err = new Error('Invalid image id');
            err.status = 400;
            return next(err);
        }

        const { filePath, mime } = await fetchRequestImage(id, req.user);

        res.sendFile(filePath, {
            headers: {
                'Content-Type': mime, // the type WE stored, not guessed from the file
                'Cache-Control': 'private, no-store' // same rule as cave images (BRL-01)
            }
        }, (err) => {
            if (err) { // row exists but file is gone from disk
                if (!res.headersSent) {
                    const notFound = new Error('Image not found');
                    notFound.status = 404;
                    return next(notFound);
                }
            }
        });
    } catch(err) {
        next(err)
    }
}

// ADMIN: GET REQUEST LIST (FR-06.09). ?status=PENDING (default) | APPROVED | REJECTED | ALL
export async function conListChangeRequests(req, res, next) {
    try {
        const requests = await fetchChangeRequests(req.query.status);

        res.status(200).json({
            success: true,
            data: requests
        });
    } catch(err) {
        next(err)
    }
}

// ADMIN: GET ONE REQUEST (FR-06.09). req.requestId comes from checkRequestId
export async function conGetChangeRequest(req, res, next) {
    try {
        const request = await fetchChangeRequestDetail(req.requestId);

        res.status(200).json({
            success: true,
            data: request // request_data = proposed, current_cave = now, images = ids
        });
    } catch(err) {
        next(err)
    }
}

// ADMIN: REJECT (FR-06.11). req.body is already cleaned by validate(rejectRequestSchema)
export async function conRejectRequest(req, res, next) {
    try {
        const request = await rejectRequest(req.requestId, req.user.user_id, req.body.request_review_note);

        console.log(`Admin ${req.user.user_username} rejected request ${request.request_id}`);
        res.status(200).json({
            success: true,
            data: request
        });
    } catch(err) {
        next(err)
    }
}

// ADMIN: APPROVE (FR-06.10). req.body is already cleaned by validate(approveRequestSchema)
export async function conApproveRequest(req, res, next) {
    try {
        const request = await approveRequest(req.requestId, req.user.user_id, req.body.cave_code); // cave_code only for ADD

        console.log(`Admin ${req.user.user_username} approved ${request.request_type} request ${request.request_id} (cave ${request.cave_code})`);
        res.status(200).json({
            success: true,
            data: request
        });
    } catch(err) {
        next(err)
    }
}