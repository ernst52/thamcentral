import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

let memberCookie;
let home; // the homepage data, fetched once and checked by several tests

before(async () => {
    memberCookie = await loginAs('MEMBER');
    const res = await request(app).get('/api/cave/home').set('Cookie', memberCookie);
    assert.equal(res.status, 200);
    home = res.body.data;
});

// Close DB pool when this file is done
after(() => pool.end());

test('GET /api/cave/home without login returns 401 (no data before login)', async () => {
    const res = await request(app).get('/api/cave/home');
    assert.equal(res.status, 401);
});

test('homepage has the 4 lists, each at most 10 caves', () => {
    for (const list of ['beginner', 'longest', 'deepest', 'recent']) {
        assert.ok(Array.isArray(home[list]), `${list} should be an array`);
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

test('beginner list only has BEGINNER caves (NULL difficulty is not easy)', () => {
    assert.ok(home.beginner.every(cave => cave.cave_difficulty === 'BEGINNER'));
});

test('recent list leaks no user info and no filenames (members see it)', () => {
    for (const cave of home.recent) {
        for (const key of Object.keys(cave)) {
            assert.ok(!key.includes('user') && !key.includes('submitted') && !key.includes('approved') && !key.includes('filename'),
                `recent list exposes ${key}`);
        }
    }
});