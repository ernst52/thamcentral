// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
// One user's own favorites, newest first. Private: only ever send it to that user (FR-08.02)
// Soft deleted caves are hidden, but the row stays, so a restored cave comes back to the list
// Same thumbnail rule as getMapCave: admin's pick, else oldest photo, else NULL
export async function getFavoritesByUserId(userId) {
    const result = await pool.query(
        `SELECT c.cave_code, c.cave_name, c.cave_province, c.cave_length, c.cave_depth, c.cave_land_status, c.cave_difficulty,
                COALESCE(
                    c.cave_thumbnail_image_id,
                    (SELECT MIN(i.image_id) FROM cave_images i WHERE i.image_cave_id = c.cave_id)
                ) AS thumbnail_image_id,
                f.favorite_created_at
         FROM cave_favorites f
         JOIN caves c ON c.cave_id = f.favorite_cave_id
         WHERE f.favorite_user_id = $1
           AND c.cave_deleted_at IS NULL
         ORDER BY f.favorite_created_at DESC, c.cave_id DESC`,
        [userId]
    );
    return result.rows; // [] if no favorites yet
}

// For the heart button on the cave page: filled or empty
export async function isFavorite(userId, caveId) {
    const result = await pool.query(
        `SELECT EXISTS (
             SELECT 1 FROM cave_favorites
             WHERE favorite_user_id = $1 AND favorite_cave_id = $2
         ) AS is_favorite`,
        [userId, caveId]
    );
    return result.rows[0].is_favorite; // always true or false
}

// POST
// Already a favorite = do nothing, not an error: a double click on the heart should still end up "favorited"
export async function createFavorite(userId, caveId) {
    await pool.query(
        `INSERT INTO cave_favorites (favorite_user_id, favorite_cave_id)
         VALUES ($1, $2)
         ON CONFLICT (favorite_user_id, favorite_cave_id) DO NOTHING`,
        [userId, caveId]
    );
}

// DELETE
// Hard delete, own favorites only: userId comes from the login cookie. Not a favorite = 0 rows deleted, also not an error
export async function deleteFavorite(userId, caveId) {
    await pool.query(
        `DELETE FROM cave_favorites
         WHERE favorite_user_id = $1 AND favorite_cave_id = $2`,
        [userId, caveId]
    );
}