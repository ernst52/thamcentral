// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
// One user's own visits, newest trip first. Has dates and notes, so only ever send it to that user
// No cave_deleted_at filter: a deleted cave stays in the member's history, the frontend just doesn't link to it
export async function getVisitsByUserId(userId) {
    const result = await pool.query(
        `SELECT v.visit_id, to_char(v.visit_date, 'YYYY-MM-DD') AS visit_date, v.visit_note, v.visit_created_at,
                c.cave_code, c.cave_name, c.cave_province, c.cave_deleted_at IS NOT NULL AS cave_is_deleted
         FROM cave_visits v
         JOIN caves c ON c.cave_id = v.visit_cave_id
         WHERE v.visit_user_id = $1
         ORDER BY v.visit_date DESC, v.visit_id DESC`,
        [userId]
    );
    return result.rows; // [] if no visits yet
}

// Totals for the cave page (FR-08.05). Numbers only: no dates, notes or names, every member sees this
export async function getVisitTotalsByCaveId(caveId) {
    const result = await pool.query(
        `SELECT COUNT(*)::int AS total_visits, -- ::int because pg returns COUNT as a string
                COUNT(DISTINCT visit_user_id)::int AS total_visitors
         FROM cave_visits
         WHERE visit_cave_id = $1`,
        [caveId]
    );
    return result.rows[0]; // always one row, 0 and 0 if nobody has logged a visit
}

// Totals for a user's profile. Numbers only, so this one is safe to show on other members' public profiles too
export async function getVisitStatsByUserId(userId) {
    const result = await pool.query(
        `SELECT COUNT(*)::int AS total_visits,
                COUNT(DISTINCT visit_cave_id)::int AS total_caves
         FROM cave_visits
         WHERE visit_user_id = $1`,
        [userId]
    );
    return result.rows[0]; // always one row, 0 and 0 if they have no visits
}

// POST
// Same cave twice is fine, even on the same day: every visit is its own row (FR-08.01)
export async function createVisit(userId, caveId, date, note) {
    const result = await pool.query(
        `INSERT INTO cave_visits (visit_user_id, visit_cave_id, visit_date, visit_note)
         VALUES ($1, $2, $3, $4)
         RETURNING visit_id, to_char(visit_date, 'YYYY-MM-DD') AS visit_date, visit_note, visit_created_at`,
        [userId, caveId, date, note]
    );
    return result.rows[0];
}

// DELETE
// Hard delete. visit_user_id in the WHERE is the ownership check: someone else's visit matches no row (FR-08.03)
export async function deleteVisit(visitId, userId) {
    const result = await pool.query(
        `DELETE FROM cave_visits
         WHERE visit_id = $1 AND visit_user_id = $2
         RETURNING visit_id`,
        [visitId, userId]
    );
    return result.rows[0]; // undefined if no such visit OR it belongs to someone else
}