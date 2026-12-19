// Route → Controller → Service → Model
import pool from '../config/db.js';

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