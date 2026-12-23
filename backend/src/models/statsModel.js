// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
// Numbers for the admin dashboard. Each subquery returns exactly one row, so CROSS JOIN just puts them side by side
// ::int because pg returns COUNT as a string ("6293")
export async function getAdminStats() {
    const result = await pool.query(
        `SELECT *
         FROM (
             SELECT COUNT(*) FILTER (WHERE cave_deleted_at IS NULL)::int AS caves_live,
                    COUNT(*) FILTER (WHERE cave_deleted_at IS NOT NULL)::int AS caves_deleted
             FROM caves
         ) c
         CROSS JOIN (
             SELECT COUNT(*) FILTER (WHERE user_status = 'ACTIVE')::int AS users_active,
                    COUNT(*) FILTER (WHERE user_status = 'PENDING')::int AS users_pending,
                    COUNT(*) FILTER (WHERE user_status = 'SUSPENDED')::int AS users_suspended,
                    COUNT(*) FILTER (WHERE user_status = 'REVOKED')::int AS users_revoked
             FROM users
         ) u
         CROSS JOIN (
             SELECT COUNT(*)::int AS requests_pending
             FROM change_requests
             WHERE request_status = 'PENDING'
         ) r`
    );
    return result.rows[0]; // always one row, empty tables just give 0
}