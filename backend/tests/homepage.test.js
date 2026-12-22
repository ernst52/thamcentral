import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

let adminCookie;
let memberCookie;
let home; // the homepage data, fetched once and checked by several tests
let pick; // { cave_code } a live cave that is NOT on the beginner list, the tests add and remove it

before(async () => {
    adminCookie = await loginAs('ADMIN');
    memberCookie = await loginAs('MEMBER');
    const res = await request(app).get('/api/cave/home').set('Cookie', memberCookie);
    assert.equal(res.status, 200);
    home = res.body.data;

    // Not rated BEGINNER on purpose: the admin's pick decides, not the difficulty
    const result = await pool.query(
        `SELECT cave_code FROM caves
         WHERE cave_deleted_at IS NULL
           AND cave_beginner_recommended_at IS NULL
           AND cave_difficulty IS DISTINCT FROM 'BEGINNER'
         ORDER BY cave_id
         LIMIT 1`
    );
    pick = result.rows[0];
});

// Take the test cave off the list even if a test failed halfway, then close DB pool when this file is done
after(async () => {
    if (pick) await pool.query('UPDATE caves SET cave_beginner_recommended_at = NULL WHERE cave_code = $1', [pick.cave_code]);
    await pool.end();
});

test('GET /api/cave/home without login returns 401 (no data before login)', async () => {
    const res = await request(app).get('/api/cave/home');
    assert.equal(res.status, 401);
});

test('homepage has the 4 lists, the automatic ones at most 10 caves', () => {
    for (const list of ['beginner', 'longest', 'deepest', 'recent']) {
        assert.ok(Array.isArray(home[list]), `${list} should be an array`);
    }
    for (const list of ['longest', 'deepest', 'recent']) { // beginner has no limit, the admin decides
        assert.ok(home[list].length <= 10, `${list} has more than 10`);
    }
});

// [list, column]: top 10 lists are automatic, biggest first, no NULLs sneaking to the top (Postgres DESC puts NULLs first)
for (const [list, column] of [['longest', 'cave_length'], ['deepest', 'cave_depth']]) {
    test(`${list} is sorted by ${column} high to low, no nulls`, () => {
        const values = home[list].map(cave => parseFloat(cave[column])); // NUMERIC comes back as a string
        assert.ok(values.every(v => !Number.isNaN(v)), `${list} has a null ${column}`);
        for (let i = 1; i < values.length; i++) {
            assert.ok(values[i - 1] >= values[i], `${list} out of order at position ${i}`);
        }
    });
}

test('admin adds a cave to the beginner list and removes it again', async () => {
    const url = `/api/admin/caves/${pick.cave_code}/recommendation`;
    const getBeginner = async () => {
        const res = await request(app).get('/api/cave/home').set('Cookie', memberCookie);
        return res.body.data.beginner;
    };

    const added = await request(app).post(url).set('Cookie', adminCookie);
    assert.equal(added.status, 200);
    assert.equal((await getBeginner())[0].cave_code, pick.cave_code); // newest pick comes first

    const again = await request(app).post(url).set('Cookie', adminCookie);
    assert.equal(again.body.data.cave_beginner_recommended_at, added.body.data.cave_beginner_recommended_at); // adding twice keeps the date

    const removed = await request(app).delete(url).set('Cookie', adminCookie);
    assert.equal(removed.status, 200);
    assert.ok((await getBeginner()).every(cave => cave.cave_code !== pick.cave_code));
});

test('member cannot change the beginner list (403)', async () => {
    const url = `/api/admin/caves/${pick.cave_code}/recommendation`;
    const add = await request(app).post(url).set('Cookie', memberCookie);
    const remove = await request(app).delete(url).set('Cookie', memberCookie);
    assert.equal(add.status, 403);
    assert.equal(remove.status, 403);
});

test('recommending a cave that does not exist returns 404', async () => {
    const res = await request(app).post('/api/admin/caves/NOPE99/recommendation').set('Cookie', adminCookie);
    assert.equal(res.status, 404);
});

test('recent list leaks no user info and no filenames (members see it)', () => {
    for (const cave of home.recent) {
        for (const key of Object.keys(cave)) {
            assert.ok(!key.includes('user') && !key.includes('submitted') && !key.includes('approved') && !key.includes('filename'),
                `recent list exposes ${key}`);
        }
    }
});