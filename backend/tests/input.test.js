import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const cookies = {}; // role -> "jwt=..."

before(async () => {
    cookies.MEMBER = await loginAs('MEMBER');
    cookies.ADMIN = await loginAs('ADMIN');
});

// Close DB pool when this file is done
after(() => pool.end());

// FR-06.01: Joi blocks bad cave data BEFORE the controller, so none of these write anything
const BAD_CAVES = [
    [{ cave_code: 'TEST-1', cave_name: 'TEST-x', cave_id: 1 }, 'unknown field cave_id'],
    [{ cave_code: 'TEST-1', cave_name: 'TEST-x', cave_province: 'Atlantis' }, 'province not in the 77'],
    [{ cave_code: "'; DROP TABLE caves;--", cave_name: 'TEST-x' }, 'SQL in cave_code'],
    [{ cave_code: 'TEST-1', cave_name: 'TEST-x', cave_latitude: 999 }, 'latitude out of range'],
    [{ cave_code: 'TEST-1', cave_name: 'TEST-x', cave_land_status: 'MAYBE' }, 'land status not allowed'],
    [{ cave_name: 'TEST-x' }, 'missing cave_code'],
];

for (const [body, why] of BAD_CAVES) {
    test(`POST /api/admin/caves rejects: ${why}`, async () => {
        const res = await request(app).post('/api/admin/caves').set('Cookie', cookies.ADMIN).send(body);
        assert.equal(res.status, 400);
    });
}

test('PATCH /api/admin/caves/:code cannot change cave_code', async () => {
    const res = await request(app).patch('/api/admin/caves/TT0001')
        .set('Cookie', cookies.ADMIN).send({ cave_code: 'HACKED' });
    assert.equal(res.status, 400);
});

// Search values go in as $1 params, never glued into SQL: injection text is just a search word
test('SQL injection text in map search is harmless', async () => {
    const res = await request(app)
        .get('/api/cave/map')
        .query({ search: "' OR 1=1; DROP TABLE caves;--", sort: 'cave_id; DROP TABLE caves', order: 'desc; --' })
        .set('Cookie', cookies.MEMBER);
    assert.equal(res.status, 200); // not 500 = query didn't break
});

// NFR-07: private filename of the survey map never leaves the server (Day 16)
test('cave responses never include cave_map_filename', async () => {
    const list = await request(app).get('/api/cave').query({ pageSize: 50 }).set('Cookie', cookies.MEMBER);
    const one = await request(app).get('/api/cave/TT0001').set('Cookie', cookies.MEMBER);
    assert.equal(list.status, 200);
    assert.ok(!JSON.stringify(list.body).includes('cave_map_filename'));
    assert.ok(!JSON.stringify(one.body).includes('cave_map_filename'));
});

// Pagination: pageSize/currentPage must be clamped, not passed raw into LIMIT/OFFSET
const BAD_PAGES = [
    [{ pageSize: -1 }, 'negative pageSize'],
    [{ currentPage: 0 }, 'page 0 (negative OFFSET)'],
    [{ currentPage: -5 }, 'negative page'],
    [{ pageSize: 'abc', currentPage: 'xyz' }, 'not numbers'],
];

for (const [query, why] of BAD_PAGES) {
    test(`GET /api/cave handles bad pagination: ${why}`, async () => {
        const res = await request(app).get('/api/cave').query(query).set('Cookie', cookies.MEMBER);
        assert.equal(res.status, 200); // falls back to defaults instead of a 500
    });
}

test('GET /api/cave caps pageSize so the whole DB cannot be pulled in one call', async () => {
    const res = await request(app).get('/api/cave').query({ pageSize: 100000 }).set('Cookie', cookies.MEMBER);
    assert.equal(res.status, 200);
    assert.ok(res.body.data.length <= 100, `got ${res.body.data.length} caves in one page`);
});