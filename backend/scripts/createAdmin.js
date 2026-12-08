import dotenv from 'dotenv';
import bcrypt from 'bcrypt';

dotenv.config();
import pool from '../src/config/db.js';

createAdmin();

async function createAdmin() {
    const [username, password] = process.argv.slice(2); // node scripts/createAdmin.js <username> <password>
    if (!username || !password) {
        console.error('Usage: node scripts/createAdmin.js <username> <password>');
        process.exit(1);
    }

    try {
        const hash = await bcrypt.hash(password, 10);
        const result = await pool.query(
            `INSERT INTO users (user_username, user_password_hash, user_role, user_status)
             VALUES ($1, $2, 'ADMIN', 'ACTIVE')
             RETURNING user_id, user_username, user_role, user_status`,
            [username, hash]
        );
        console.log('Admin created:', result.rows[0]);
    } catch (err) {
        console.error('Failed:', err.message);
    } finally {
        await pool.end(); // close DB so the script exits
    }
}