// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
export async function getCurrentTerms() {
    const result = await pool.query(
        `SELECT terms_id, terms_version, terms_content, terms_published_at
         FROM terms_versions
         ORDER BY terms_published_at DESC
         LIMIT 1`
    );
    return result.rows[0]; // latest version = current, undefined if no terms yet
}

export async function hasAcceptedTerms(userId, termsId) {
    const result = await pool.query(
        `SELECT 1 FROM terms_acceptances
         WHERE acceptance_user_id = $1 AND acceptance_terms_id = $2`,
        [userId, termsId]
    );
    return result.rows.length > 0; // true / false
}

// POST
export async function acceptTerms(userId, termsId) {
    const result = await pool.query(
        `INSERT INTO terms_acceptances (acceptance_user_id, acceptance_terms_id)
         VALUES ($1, $2)
         ON CONFLICT (acceptance_user_id, acceptance_terms_id) DO NOTHING
         RETURNING acceptance_accepted_at`,
        [userId, termsId]
    );
    return result.rows[0]; // undefined if already accepted before
}