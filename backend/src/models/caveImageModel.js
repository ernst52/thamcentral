// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
// Only returns the image if its cave isn't soft deleted, so deleted caves' photos stay hidden too
export async function getCaveImageById(id) {
    const result = await pool.query(
        `SELECT i.image_id, i.image_filename, i.image_mime
         FROM cave_images i
         JOIN caves c ON c.cave_id = i.image_cave_id
         WHERE i.image_id = $1
           AND c.cave_deleted_at IS NULL`,
        [id]
    );
    return result.rows[0]; // undefined if not found
}

// All images of one cave, for the cave detail page (FR-03.05)
// No filename here: clients only get image_id and load it through /api/cave/images/:id
export async function getCaveImagesByCaveId(caveId) {
    const result = await pool.query(
        `SELECT image_id, image_mime, image_created_at
         FROM cave_images
         WHERE image_cave_id = $1
         ORDER BY image_id ASC`,
        [caveId]
    );
    return result.rows; // [] if the cave has no images
}

// POST
export async function createCaveImage(caveId, filename, mime, size, uploadedBy) {
    const result = await pool.query(
        `INSERT INTO cave_images (image_cave_id, image_filename, image_mime, image_size, image_uploaded_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING image_id, image_cave_id, image_mime, image_size, image_created_at`,
        [caveId, filename, mime, size, uploadedBy]
    );
    return result.rows[0]; // filename not returned, clients only ever see image_id
}

// DELETE
// Hard delete: the row goes, service deletes the file using the returned filename
export async function deleteCaveImage(id) {
    const result = await pool.query(
        `DELETE FROM cave_images WHERE image_id = $1
         RETURNING image_id, image_cave_id, image_filename`,
        [id]
    );
    return result.rows[0]; // undefined if not found
}