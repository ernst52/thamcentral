import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const cookies = {}; // role -> "jwt=..."

// Log in once per role for the whole file, not once per test
before(async () => {
    cookies.MEMBER = await loginAs('MEMBER');
    cookies.CONTRIBUTOR = await loginAs('CONTRIBUTOR');
    cookies.ADMIN = await loginAs('ADMIN');
});

// Close DB pool when this file is done
after(() => pool.end());

// [role, method, path, why]: logged in but wrong role -> 403 (not 401, they ARE logged in)
const FORBIDDEN = [
    ['MEMBER', 'get', '/api/admin/users', 'admin only'],
    ['MEMBER', 'post', '/api/admin/caves', 'admin only'],
    ['MEMBER', 'get', '/api/cave/TT0001/changelog', 'FR-06.08 members cannot see who changed what'],
    ['MEMBER', 'post', '/api/requests', 'FR-06.05 contributors only'],
    ['CONTRIBUTOR', 'get', '/api/admin/requests', 'contributors cannot review requests'],
    ['CONTRIBUTOR', 'patch', '/api/admin/requests/1/approve', 'contributors cannot approve'],
    ['CONTRIBUTOR', 'delete', '/api/admin/caves/TT0001', 'contributors cannot delete directly'],
    ['ADMIN', 'post', '/api/requests', 'Day 17: admin edits directly, no proposals'],
];

for (const [role, method, path, why] of FORBIDDEN) {
    test(`${role} ${method.toUpperCase()} ${path} returns 403 (${why})`, async () => {
        const res = await request(app)[method](path).set('Cookie', cookies[role]);
        assert.equal(res.status, 403);
    });
}

// The same changelog route works for the roles that ARE allowed
test('CONTRIBUTOR can GET changelog', async () => {
    const res = await request(app).get('/api/cave/TT0001/changelog').set('Cookie', cookies.CONTRIBUTOR);
    assert.notEqual(res.status, 403); // 200, or 404 if TT0001 is soft-deleted; never forbidden
});