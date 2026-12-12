// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
export async function getUserByUsername(username) {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_password_hash, user_role, user_status
         FROM users WHERE user_username = $1`,
        [username]
    );
    return result.rows[0]; // undefined if not found
}

export async function getUserById(id) {
    const result = await pool.query(
        `SELECT user_id, user_username, user_display_name, user_role, user_status
         FROM users WHERE user_id = $1`,
        [id]
    );
    return result.rows[0]; // undefined if not found
}