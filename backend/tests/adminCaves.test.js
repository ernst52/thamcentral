import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const CODE = 'TESTADM1'; // throwaway cave made here, so real caves are never deleted or restored
const cookies = {}; // role -> "jwt=..."

before(async () => {
    for (const role of ['ADMIN', 'CONTRIBUTOR', 'MEMBER']) cookies[role] = await loginAs(role);
    await pool.query('DELETE FROM caves WHERE cave_code = $1', [CODE]); // leftover from a run that crashed
    await pool.query(`INSERT INTO caves (cave_code, cave_name, cave_province) VALUES ($1, 'Admin 100% test cave', 'Krabi')`, [CODE]);
});

after(async () => {
    await pool.query('DELETE FROM caves WHERE cave_code = $1', [CODE]); // its changelog goes too (ON DELETE CASCADE)
    await pool.end();
});

// ACCESS: all three routes are admin only
for (const [method, url] of [['get', '/api/admin/stats'], ['get', '/api/admin/caves'], ['patch', `/api/admin/caves/${CODE}/restore`]]) {
    test(`${method.toUpperCase()} ${url} without cookie returns 401 and no data`, async () => {
        const res = await request(app)[method](url);
        assert.equal(res.status, 401);
        assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
    });

    for (const role of ['MEMBER', 'CONTRIBUTOR']) {
        test(`${role} ${method.toUpperCase()} ${url} returns 403`, async () => {
            const res = await request(app)[method](url).set('Cookie', cookies[role]);
            assert.equal(res.status, 403);
        });
    }
}

// STATS
// Checks the shape, not exact totals: other test files add and remove rows at the same time
test('stats returns every count as a number', async () => {
    const res = await request(app).get('/api/admin/stats').set('Cookie', cookies.ADMIN);
    assert.equal(res.status, 200);

    const { caves, users, requests } = res.body.data;
    assert.deepEqual(Object.keys(caves), ['live', 'deleted']);
    assert.deepEqual(Object.keys(users), ['active', 'pending', 'suspended', 'revoked']);
    assert.deepEqual(Object.keys(requests), ['pending']);

    for (const count of [...Object.values(caves), ...Object.values(users), ...Object.values(requests)]) {
        assert.ok(Number.isInteger(count)); // "6293" as a string would fail here
    }
    assert.ok(caves.live >= 1); // at least the test cave
    assert.ok(users.active >= 3); // at least the 3 test users
});



// CAVE LIST
const list = (query) => request(app).get('/api/admin/caves').query(query).set('Cookie', cookies.ADMIN); // .query() also encodes % for the URL

// Is the test cave in the list for this status? true / false
async function isListed(status) {
    const res = await list({ status, search: CODE });
    assert.equal(res.status, 200);
    return res.body.data.some(c => c.cave_code === CODE);
}

test('list rejects an unknown status', async () => {
    assert.equal((await list({ status: 'banana' })).status, 400);
});

test('list clamps a negative page and page size instead of crashing', async () => {
    const res = await list({ pageSize: -5, currentPage: -1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.page, 1);
});

test('search treats % and _ as normal characters', async () => {
    const found = await list({ search: '100% test' });
    assert.ok(found.body.data.some(c => c.cave_code === CODE));

    const wildcard = await list({ search: '100_ test' }); // as a wildcard, _ would match the %
    assert.equal(wildcard.status, 200);
    assert.ok(!wildcard.body.data.some(c => c.cave_code === CODE));
});

// RESTORE
const restore = (code = CODE) => request(app).patch(`/api/admin/caves/${code}/restore`).set('Cookie', cookies.ADMIN);

test('delete then restore: cave moves between lists, comes back, and both are in the changelog', async () => {
    const deleted = await request(app).delete(`/api/admin/caves/${CODE}`).set('Cookie', cookies.ADMIN);
    assert.equal(deleted.status, 200);
    assert.equal(await isListed('LIVE'), false);
    assert.equal(await isListed('DELETED'), true);
    assert.equal(await isListed('ALL'), true);

    const restored = await restore();
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.cave_deleted_at, null);
    assert.equal(await isListed('LIVE'), true);
    assert.equal(await isListed('DELETED'), false);

    const cave = await request(app).get(`/api/cave/${CODE}`).set('Cookie', cookies.MEMBER);
    assert.equal(cave.status, 200); // members can open it again

    const log = await request(app).get(`/api/cave/${CODE}/changelog`).set('Cookie', cookies.CONTRIBUTOR);
    assert.equal(log.status, 200);
    assert.deepEqual(log.body.data.map(e => e.changelog_action), ['RESTORE', 'DELETE']); // newest first
    assert.equal(log.body.data[0].submitted_by, process.env.TEST_ADMIN_USER);
});

test('restoring a live or unknown cave returns 404', async () => {
    assert.equal((await restore()).status, 404); // live again after the test above
    assert.equal((await restore('NOPE999')).status, 404);
});