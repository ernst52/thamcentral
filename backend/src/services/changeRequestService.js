import fs from 'fs/promises';
import path from 'path';
import { createChangeRequest, getChangeRequestById, createRequestImage, getRequestImageById, getChangeRequests, getChangeRequestDetail, rejectChangeRequest, deleteRequestImages, approveChangeRequest } from '../models/changeRequestModel.js';
import { CAVE_IMAGE_DIR } from '../middleware/upload.js';
import { fetchCaveByCode } from './caveService.js';

const MAX_REQUEST_IMAGES = 5; // per request

// POST
// Contributor submits a proposal (FR-06.05, .07). request = req.body already checked by Joi
export async function submitChangeRequest(request, submittedBy) {
    const { request_type, cave_code, request_data, request_reason } = request;

    let caveId = null; // ADD: the cave doesn't exist yet
    if (request_type !== 'ADD') {
        const cave = await fetchCaveByCode(cave_code); // 404 if wrong code or soft deleted
        caveId = cave.cave_id;
    }

    return await createChangeRequest(
        request_type,
        caveId,
        request_data ?? null,   // DELETE has no data
        request_reason || null, // '' is saved as NULL
        submittedBy
    );
}

// Contributor attaches a photo to their own pending request (FR-06.06)
// multer has ALREADY saved the file by the time we get here, so any failure must delete it again
export async function addRequestImage(requestId, file, userId) {
    if (!file) {
        const err = new Error('Image file is required (form-data field "image")');
        err.status = 400;
        throw err;
    }

    try {
        const request = await getChangeRequestById(requestId);
        if (!request || request.request_submitted_by !== userId) { // someone else's request looks the same as a missing one
            const err = new Error('Request not found');
            err.status = 404;
            throw err;
        }
        if (request.request_type === 'DELETE') {
            const err = new Error('Delete requests cannot have images');
            err.status = 400;
            throw err;
        }
        if (request.image_count >= MAX_REQUEST_IMAGES) {
            const err = new Error(`A request can have at most ${MAX_REQUEST_IMAGES} images`);
            err.status = 400;
            throw err;
        }

        const image = await createRequestImage(requestId, file.filename, file.mimetype, file.size);
        if (!image) { // the insert only works while the request is PENDING
            const err = new Error('Request was already reviewed');
            err.status = 409;
            throw err;
        }
        return image;
    } catch (err) {
        await fs.unlink(file.path).catch(() => {}); // no orphan files on disk
        throw err;
    }
}

// GET
// Where the image file is + its type, for sendFile. Only the submitter and admins may see it before approval
export async function fetchRequestImage(imageId, user) {
    const image = await getRequestImageById(imageId);

    const allowed = image && (user.user_role === 'ADMIN' || image.request_submitted_by === user.user_id);
    if (!allowed) { // missing OR not yours, same answer either way
        const err = new Error('Image not found');
        err.status = 404;
        throw err;
    }

    return {
        filePath: path.join(CAVE_IMAGE_DIR, image.request_image_filename),
        mime: image.request_image_mime
    };
}

// ADMIN REVIEW (FR-06.09)
const LIST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'];

export async function fetchChangeRequests(status = 'PENDING') { // no ?status= in the URL → the ones waiting for a decision
    if (!LIST_STATUSES.includes(status)) {
        const err = new Error(`status must be one of: ${LIST_STATUSES.join(', ')}`);
        err.status = 400;
        throw err;
    }
    return await getChangeRequests(status === 'ALL' ? null : status);
}

export async function fetchChangeRequestDetail(id) {
    const request = await getChangeRequestDetail(id);
    if (!request) {
        const err = new Error('Request not found');
        err.status = 404;
        throw err;
    }
    return request;
}

// PATCH
export async function rejectRequest(id, reviewedBy, note) {
    const rejected = await rejectChangeRequest(id, reviewedBy, note);
    if (!rejected) { // nothing updated: find out why, to give the right answer
        const request = await fetchChangeRequestDetail(id); // 404 if it doesn't exist
        const err = new Error(`Request was already ${request.request_status.toLowerCase()}`);
        err.status = 409;
        throw err;
    }

    // Rejected photos are never needed again: remove rows first, then files
    // The rejection is already saved, so a cleanup problem is only logged, it must not turn into an error
    try {
        const filenames = await deleteRequestImages(id);
        for (const filename of filenames) {
            await fs.unlink(path.join(CAVE_IMAGE_DIR, filename))
                .catch(err => console.error(`Could not delete file ${filename}: ${err.message}`));
        }
    } catch (err) {
        console.error(`Could not delete images of request ${id}: ${err.message}`);
    }

    return rejected;
}

// caveCode is only needed for ADD, the admin picks it here (FR-06.10)
export async function approveRequest(id, reviewedBy, caveCode) {
    const request = await fetchChangeRequestDetail(id); // 404 if it doesn't exist
    const { request_type, request_status, request_data, current_cave, images } = request;

    let problem; // [status, message]
    if (request_status !== 'PENDING') {
        problem = [409, `Request was already ${request_status.toLowerCase()}`];
    } else if (request_type === 'ADD' && !caveCode) {
        problem = [400, 'cave_code is required to approve a new cave'];
    } else if (request_type !== 'ADD' && current_cave.cave_deleted_at) {
        problem = [409, 'This cave was already deleted, reject the request instead'];
    } else if (request_type === 'EDIT' && Object.keys(request_data).length === 0 && images.length === 0) {
        problem = [400, 'Request has no changes and no images, reject it instead'];
    }
    if (problem) {
        const err = new Error(problem[1]);
        err.status = problem[0];
        throw err;
    }

    let approved;
    try {
        approved = await approveChangeRequest(id, reviewedBy, caveCode);
    } catch (err) {
        if (err.code === '23505') { // Postgres unique_violation on cave_code
            const conflict = new Error(`Cave code ${caveCode} already exists`);
            conflict.status = 409;
            throw conflict;
        }
        throw err; // anything else stays a 500
    }

    if (!approved) { // passed the checks above, but someone else changed it a moment later
        const err = new Error('Request or cave was changed by someone else, reload and try again');
        err.status = 409;
        throw err;
    }
    return approved;
}