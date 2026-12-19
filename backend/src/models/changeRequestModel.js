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