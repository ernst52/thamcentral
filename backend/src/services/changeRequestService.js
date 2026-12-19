import fs from 'fs/promises';
import path from 'path';
import { createChangeRequest, getChangeRequestById, createRequestImage, getRequestImageById } from '../models/changeRequestModel.js';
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