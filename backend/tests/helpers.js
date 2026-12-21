import request from 'supertest';
import app from '../app.js';

// Logs in as a test user from .env and returns the cookie string to send back, e.g. "jwt=eyJ..."
// role = 'ADMIN' | 'MEMBER' | 'CONTRIBUTOR' -> reads TEST_<ROLE>_USER / TEST_<ROLE>_PASS
export async function loginAs(role) {
    const username = process.env[`TEST_${role}_USER`];
    const password = process.env[`TEST_${role}_PASS`];
    if (!username || !password) throw new Error(`Missing TEST_${role}_USER / TEST_${role}_PASS in .env`);

    const res = await request(app)
        .post('/api/auth/login')
        .send({ username, password });
    if (res.status !== 200) throw new Error(`Login as ${role} failed: ${res.status} ${JSON.stringify(res.body)}`);

    // set-cookie looks like "jwt=eyJ...; Path=/; HttpOnly; SameSite=Lax", we only need the "jwt=..." part
    const jwtCookie = res.headers['set-cookie'].find(c => c.startsWith('jwt='));
    return jwtCookie.split(';')[0];
}