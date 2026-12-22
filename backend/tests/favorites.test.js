import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const URL = '/api/users/me/favorites';
const CODE = 'TESTFAV1'; // throwaway cave made here, so real caves and real favorites are never touched

let ownerCookie; // the member favorites the cave
let otherCookie; // the contributor must never see it

const add = (cookie = ownerCookie, code = CODE) => request(app).post(`${URL}/${code}`).set('Cookie', cookie);
const remove = (cookie = ownerCookie, code = CODE) => request(app).delete(`${URL}/${code}`).set('Cookie', cookie);

// How many times the test cave is in this user's list: 0 or 1, never 2
async function countInList(cookie) {
    const res = await request(app).get(URL).set('Cookie', cookie);
    assert.equal(res.status, 200);
    return res.body.data.filter(c => c.cave_code === CODE).length;
}

// What the heart button on the cave page would show
async function getHeart(cookie) {
    const res = await request(app).get(`/api/cave/${CODE}`).set('Cookie', cookie);
    assert.equal(res.status, 200);
    return res.body.data.is_favorite;
}

before(async () => {
    ownerCookie = await loginAs('MEMBER');
    otherCookie = await loginAs('CONTRIBUTOR');
    await pool.query('DELETE FROM caves WHERE cave_code = $1', [CODE]); // leftover from a run that crashed
    await pool.query(`INSERT INTO caves (cave_code, cave_name, cave_province) VALUES ($1, 'Favorites test cave', 'Krabi')`, [CODE]);
});

after(async () => {
    await pool.query('DELETE FROM caves WHERE cave_code = $1', [CODE]); // its favorites go too (ON DELETE CASCADE)
    await pool.end();
});

for (const [method, url] of [['get', URL], ['post', `${URL}/${CODE}`], ['delete', `${URL}/${CODE}`]]) {
    test(`${method.toUpperCase()} ${url} without cookie returns 401 and no data`, async () => {
        const res = await request(app)[method](url);
        assert.equal(res.status, 401);
        assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
    });
}

test('adding twice keeps one favorite, and only the owner sees it', async () => {
    for (let i = 0; i < 2; i++) {
        const res = await add();
        assert.equal(res.status, 200);
        assert.deepEqual(res.body.data, { cave_code: CODE, is_favorite: true });
    }

    assert.equal(await countInList(ownerCookie), 1);
    assert.equal(await getHeart(ownerCookie), true);

    assert.equal(await countInList(otherCookie), 0);
    assert.equal(await getHeart(otherCookie), false);
});

test('another member removing the cave does not touch the owner\'s favorite', async () => {
    await add();
    assert.equal((await remove(otherCookie)).status, 200);
    assert.equal(await countInList(ownerCookie), 1);
});

test('removing works, and removing again is not an error', async () => {
    await add();
    for (let i = 0; i < 2; i++) {
        const res = await remove();
        assert.equal(res.status, 200);
        assert.deepEqual(res.body.data, { cave_code: CODE, is_favorite: false });
    }

    assert.equal(await countInList(ownerCookie), 0);
    assert.equal(await getHeart(ownerCookie), false);
});

test('a cave that does not exist returns 404', async () => {
    assert.equal((await add(ownerCookie, 'NOPE999')).status, 404);
    assert.equal((await remove(ownerCookie, 'NOPE999')).status, 404);
});

test('a soft deleted cave leaves the list, and comes back when restored', async () => {
    await add();

    await pool.query('UPDATE caves SET cave_deleted_at = NOW() WHERE cave_code = $1', [CODE]);
    assert.equal(await countInList(ownerCookie), 0);
    assert.equal((await add()).status, 404); // can't favorite a deleted cave

    await pool.query('UPDATE caves SET cave_deleted_at = NULL WHERE cave_code = $1', [CODE]);
    assert.equal(await countInList(ownerCookie), 1);
});