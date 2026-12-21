// Route → Controller → Service → Model
import pool from '../config/db.js';
import { createCave, updateCave, softDeleteCave } from './caveModel.js';
import { createChangelogEntry, buildCaveChanges } from './changelogModel.js';

// POST
// Saves a contributor's proposal (FR-06.05, .07). The caves table is NOT touched here, only on approval (Day 19)
// Status isn't a parameter: every new request starts as PENDING from the column default
export async function createChangeRequest(type, caveId, data, reason, submittedBy) {
    const result = await pool.query(
        `INSERT INTO change_requests (request_type, request_cave_id, request_data, request_reason, request_submitted_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING request_id, request_type, request_cave_id, request_data, request_reason, request_status, request_created_at`,
        [type, caveId, data, reason, submittedBy] // pg turns the data object into JSON for the JSONB column
    );
    return result.rows[0];
}

// One request + how many images it already has. The service uses it to check owner, type and status
export async function getChangeRequestById(id) {
    const result = await pool.query(
        `SELECT r.*,
            (SELECT COUNT(*)::int FROM change_request_images WHERE request_image_request_id = r.request_id) AS image_count
         FROM change_requests r
         WHERE r.request_id = $1`,
        [id]
    );
    return result.rows[0]; // undefined if not found
}

// Attaches an uploaded image to a request (FR-06.06)
// INSERT ... SELECT only inserts if the request is STILL pending, and FOR SHARE makes an approval
// happening at the same moment wait, so a photo can't slip in after the admin has decided
export async function createRequestImage(requestId, filename, mime, size) {
    const result = await pool.query(
        `INSERT INTO change_request_images
            (request_image_request_id, request_image_filename, request_image_mime, request_image_size)
         SELECT request_id, $2::varchar, $3::varchar, $4::int
         FROM change_requests
         WHERE request_id = $1 AND request_status = 'PENDING'
         FOR SHARE
         RETURNING request_image_id, request_image_request_id, request_image_mime, request_image_size, request_image_created_at`,
        [requestId, filename, mime, size]
    );
    return result.rows[0]; // undefined = request was reviewed in the meantime. Filename is never returned
}

// For serving one request image. Also returns who submitted the request, so the service can check who may see it
export async function getRequestImageById(imageId) {
    const result = await pool.query(
        `SELECT i.request_image_filename, i.request_image_mime, r.request_submitted_by
         FROM change_request_images i
         JOIN change_requests r ON r.request_id = i.request_image_request_id
         WHERE i.request_image_id = $1`,
        [imageId]
    );
    return result.rows[0]; // undefined if not found
}

// Admin review list (FR-06.09). status = 'PENDING' | 'APPROVED' | 'REJECTED', or null for all
// LEFT JOIN caves: ADD requests have no cave yet, a normal JOIN would hide them
export async function getChangeRequests(status) {
    const result = await pool.query(
        `SELECT r.request_id, r.request_type, r.request_status, r.request_reason, r.request_created_at,
            c.cave_code,
            COALESCE(c.cave_name, r.request_data->>'cave_name') AS cave_name, -- ADD: use the proposed name
            u.user_username AS submitted_by,
            (SELECT COUNT(*)::int FROM change_request_images WHERE request_image_request_id = r.request_id) AS image_count
         FROM change_requests r
         JOIN users u ON u.user_id = r.request_submitted_by
         LEFT JOIN caves c ON c.cave_id = r.request_cave_id
         WHERE $1::varchar IS NULL OR r.request_status = $1
         ORDER BY r.request_created_at ASC`,
        [status]
    );
    return result.rows; // oldest first, so nobody's request waits forever. [] if none
}

// Everything the admin needs to decide on one request (FR-06.09): proposal, the cave as it is NOW, and the photos
export async function getChangeRequestDetail(id) {
    const result = await pool.query(
        `SELECT r.*,
            s.user_username AS submitted_by,
            v.user_username AS reviewed_by,
            to_jsonb(c) - 'cave_map_filename' AS current_cave, -- whole cave as one object, minus the private filename (NFR-07)
            COALESCE((
                SELECT json_agg(json_build_object('request_image_id', i.request_image_id, 'request_image_mime', i.request_image_mime)
                                ORDER BY i.request_image_id)
                FROM change_request_images i
                WHERE i.request_image_request_id = r.request_id
            ), '[]') AS images
         FROM change_requests r
         JOIN users s ON s.user_id = r.request_submitted_by
         LEFT JOIN users v ON v.user_id = r.request_reviewed_by -- nobody yet while PENDING
         LEFT JOIN caves c ON c.cave_id = r.request_cave_id     -- no cave yet for ADD
         WHERE r.request_id = $1`,
        [id]
    );
    return result.rows[0]; // undefined if not found. current_cave is null for ADD
}

// PATCH
// Admin rejects a request (FR-06.11). Cave is not touched. The PENDING check is inside the UPDATE,
// so if two admins decide at the same moment, only the first one counts
export async function rejectChangeRequest(id, reviewedBy, note) {
    const result = await pool.query(
        `UPDATE change_requests
         SET request_status = 'REJECTED',
             request_reviewed_by = $2,
             request_reviewed_at = NOW(),
             request_review_note = $3
         WHERE request_id = $1 AND request_status = 'PENDING'
         RETURNING request_id, request_type, request_status, request_review_note, request_reviewed_at`,
        [id, reviewedBy, note]
    );
    return result.rows[0]; // undefined = no such request, or already reviewed
}

// DELETE
// Removes every image row of one request and hands back the filenames, so the service can delete the files
// Call it AFTER the request is rejected: uploads only work while PENDING, so no new photo can appear behind it
export async function deleteRequestImages(requestId) {
    const result = await pool.query(
        `DELETE FROM change_request_images
         WHERE request_image_request_id = $1
         RETURNING request_image_filename`,
        [requestId]
    );
    return result.rows.map(row => row.request_image_filename); // [] if it had no photos
}

// PATCH
// Admin approves a request (FR-06.10): change the cave + publish the photos + write the changelog + mark APPROVED, in ONE transaction
export async function approveChangeRequest(id, reviewedBy, caveCode) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // FOR UPDATE locks the request, so it can't be approved twice or rejected at the same moment
        const requestResult = await client.query(
            `SELECT r.*
             FROM change_requests r
             WHERE r.request_id = $1 AND r.request_status = 'PENDING'
             FOR UPDATE OF r`,
            [id]
        );
        const request = requestResult.rows[0];
        if (!request) {
            await client.query('ROLLBACK');
            return undefined; // reviewed in the meantime
        }

        // 1. EDIT/DELETE: lock the cave as it is NOW. These are the "old" values for the changelog,
        //    and nobody can change the cave between this read and our update
        let oldCave = null; // stays null for ADD, there is no cave yet
        if (request.request_type !== 'ADD') {
            const oldResult = await client.query(
                `SELECT * FROM caves
                 WHERE cave_id = $1 AND cave_deleted_at IS NULL
                 FOR UPDATE`,
                [request.request_cave_id]
            );
            oldCave = oldResult.rows[0];
            if (!oldCave) {
                await client.query('ROLLBACK');
                return undefined; // cave was deleted after the request was sent
            }
        }

        // 2. Change the cave. Passing client keeps these inside this transaction
        let cave;
        if (request.request_type === 'ADD') {
            cave = await createCave({ ...request.request_data, cave_code: caveCode }, client);
        } else if (request.request_type === 'DELETE') {
            cave = await softDeleteCave(oldCave.cave_code, client);
        } else if (Object.keys(request.request_data).length > 0) {
            cave = await updateCave(oldCave.cave_code, request.request_data, client);
        } else {
            cave = oldCave; // photo-only EDIT: nothing to update
        }

        // 3. Move the photos to the cave. Files stay where they are, only the rows move, so each file has ONE owner
        const moved = await client.query(
            `WITH moved AS (
                DELETE FROM change_request_images
                WHERE request_image_request_id = $1
                RETURNING request_image_id, request_image_filename, request_image_mime, request_image_size
             )
             INSERT INTO cave_images (image_cave_id, image_filename, image_mime, image_size, image_uploaded_by)
             SELECT $2::int, request_image_filename, request_image_mime, request_image_size, $3::int
             FROM moved
             ORDER BY request_image_id`,
            [id, cave.cave_id, request.request_submitted_by] // credit the contributor, not the admin
        );

        // 4. Changelog with submitter + approver (FR-06.08, .10). DELETE has no field changes, the action says it all
        const changes = request.request_type === 'DELETE' ? {} : buildCaveChanges(oldCave, cave);
        const entry = await createChangelogEntry({
            caveId: cave.cave_id,
            requestId: request.request_id,
            action: request.request_type,
            changes,
            imagesAdded: moved.rowCount, // how many photos were just published
            submittedBy: request.request_submitted_by,
            approvedBy: reviewedBy
        }, client);

        // 5. Mark it approved. ADD also gets linked to the cave it created
        const approvedResult = await client.query(
            `UPDATE change_requests
             SET request_status = 'APPROVED',
                 request_reviewed_by = $2,
                 request_reviewed_at = NOW(),
                 request_cave_id = $3
             WHERE request_id = $1
             RETURNING request_id, request_type, request_cave_id, request_status, request_reviewed_at`,
            [id, reviewedBy, cave.cave_id]
        );

        await client.query('COMMIT');
        return { ...approvedResult.rows[0], cave_code: cave.cave_code, changelog_id: entry.changelog_id };
    } catch (err) {
        await client.query('ROLLBACK'); // e.g. cave code already taken: nothing at all is changed, no changelog either
        throw err;
    }  finally {
        client.release();
    }
}