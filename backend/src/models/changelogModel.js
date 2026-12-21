// Route → Controller → Service → Model
import pool from '../config/db.js';

// GET
// One cave's history for the cave page (FR-06.08), newest first
// Usernames instead of ids. approved_by is null for a direct admin change
export async function getChangelogByCaveId(caveId) {
    const result = await pool.query(
        `SELECT l.changelog_id, l.changelog_action, l.changelog_changes, l.changelog_images_added,
            l.changelog_request_id, l.changelog_created_at,
            s.user_username AS submitted_by,
            a.user_username AS approved_by
         FROM cave_changelog l
         JOIN users s ON s.user_id = l.changelog_submitted_by
         LEFT JOIN users a ON a.user_id = l.changelog_approved_by -- LEFT: direct admin changes have no approver
         WHERE l.changelog_cave_id = $1
         ORDER BY l.changelog_created_at DESC, l.changelog_id DESC`,
        [caveId]
    );
    return result.rows; // [] if the cave has no history yet
}

// POST
// Writes one changelog entry (FR-06.08, .10). Rows are only ever added, never edited or deleted
// db = pool normally, or the transaction client, so the entry is saved together with the change itself
// requestId + approvedBy: both set when it comes from an approved request, both null for a direct admin change
export async function createChangelogEntry(entry, db = pool) {
    const { caveId, requestId = null, action, changes = {}, imagesAdded = 0, submittedBy, approvedBy = null } = entry;

    const result = await db.query(
        `INSERT INTO cave_changelog
            (changelog_cave_id, changelog_request_id, changelog_action, changelog_changes,
             changelog_images_added, changelog_submitted_by, changelog_approved_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [caveId, requestId, action, changes, imagesAdded, submittedBy, approvedBy] // pg turns changes into JSON for the JSONB column
    );
    return result.rows[0];
}

// Columns that are bookkeeping, not cave info, so they never show up in the history
// cave_map_* is skipped too: the filename is private (NFR-07), and map uploads aren't part of a change request
const CHANGELOG_SKIP = ['cave_id', 'cave_updated_at', 'cave_deleted_at'];

// Compares the cave before and after, returns only what changed: {"cave_depth": {"old": "50.00", "new": "62.00"}}
// oldCave = null for ADD, so every filled-in field shows as old: null
// Both rows should come straight from Postgres (RETURNING *), so numbers are compared the same way (DECIMAL comes back as a string)
export function buildCaveChanges(oldCave, newCave) {
    const changes = {};
    for (const [field, value] of Object.entries(newCave)) {
        if (CHANGELOG_SKIP.includes(field) || field.startsWith('cave_map_')) continue;

        const oldValue = oldCave?.[field] ?? null; // ?. because oldCave is null for ADD
        const newValue = value ?? null;
        if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) { // also works for arrays like cave_tags
            changes[field] = { old: oldValue, new: newValue };
        }
    }
    return changes; // {} = nothing changed (photo-only edit, or DELETE)
}