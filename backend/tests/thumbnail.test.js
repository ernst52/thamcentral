import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

let adminCookie;
let memberCookie;
let cave;         // { cave_id, cave_code, original, ids } a live cave with 2+ photos, picked from the DB
let otherImageId; // a photo that belongs to a DIFFERENT cave

const url = () => `/api/admin/caves/${cave.cave_code}/thumbnail`;

before(async () => {
    adminCookie = await loginAs('ADMIN');
    memberCookie = await loginAs('MEMBER');

    // Use real photos instead of uploading files in a test. 2+ photos so "picked" and "oldest" are different ids
    const caveResult = await pool.query(
        `SELECT c.cave_id, c.cave_code, c.cave_thumbnail_image_id AS original,
                array_agg(i.image_id ORDER BY i.image_id) AS ids
         FROM caves c
         JOIN cave_images i ON i.image_cave_id = c.cave_id
         WHERE c.cave_deleted_at IS NULL
         GROUP BY c.cave_id
         HAVING COUNT(*) >= 2
         LIMIT 1`
    );
    cave = caveResult.rows[0];
    if (!cave) return; // tests below skip themselves

    const otherResult = await pool.query(
        'SELECT image_id FROM cave_images WHERE image_cave_id <> $1 LIMIT 1',
        [cave.cave_id]
    );
    otherImageId = otherResult.rows[0]?.image_id;
});

// Put the thumbnail back the way it was, then close the DB pool
after(async () => {
    if (cave) {
        await pool.query('UPDATE caves SET cave_thumbnail_image_id = $1 WHERE cave_id = $2', [cave.original, cave.cave_id]);
    }
    await pool.end();
});

test('member cannot set a thumbnail (403)', async (t) => {
    if (!cave) return t.skip('no live cave with 2+ photos in this DB');
    const res = await request(app).patch(url()).set('Cookie', memberCookie).send({ image_id: cave.ids[0] });
    assert.equal(res.status, 403);
});

test('admin picks the 2nd photo: detail and map both return it', async (t) => {
    if (!cave) return t.skip('no live cave with 2+ photos in this DB');
    const picked = cave.ids[1]; // not the oldest, so the fallback can't fake a pass

    const res = await request(app).patch(url()).set('Cookie', adminCookie).send({ image_id: picked });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.cave_thumbnail_image_id, picked);

    const detail = await request(app).get(`/api/cave/${cave.cave_code}`).set('Cookie', adminCookie);
    assert.equal(detail.body.data.thumbnail_image_id, picked);

    const map = await request(app).get(`/api/cave/map?search=${cave.cave_code}`).set('Cookie', adminCookie);
    const pin = map.body.data.find(c => c.cave_code === cave.cave_code); // search is ILIKE, may match more caves
    assert.equal(pin.thumbnail_image_id, picked);
});

test('null clears it: detail and map fall back to the oldest photo', async (t) => {
    if (!cave) return t.skip('no live cave with 2+ photos in this DB');
    const res = await request(app).patch(url()).set('Cookie', adminCookie).send({ image_id: null });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.cave_thumbnail_image_id, null);

    const detail = await request(app).get(`/api/cave/${cave.cave_code}`).set('Cookie', adminCookie);
    assert.equal(detail.body.data.thumbnail_image_id, cave.ids[0]);

    const map = await request(app).get(`/api/cave/map?search=${cave.cave_code}`).set('Cookie', adminCookie);
    const pin = map.body.data.find(c => c.cave_code === cave.cave_code);
    assert.equal(pin.thumbnail_image_id, cave.ids[0]);
});

test("another cave's photo is refused (400)", async (t) => {
    if (!cave || !otherImageId) return t.skip('need photos on 2 different caves');
    const res = await request(app).patch(url()).set('Cookie', adminCookie).send({ image_id: otherImageId });
    assert.equal(res.status, 400);
});

// Bad bodies never reach the DB. {} matters most: missing must NOT quietly clear the thumbnail
for (const [label, body] of [['string id', { image_id: '12' }], ['missing image_id', {}], ['negative id', { image_id: -1 }]]) {
    test(`bad body (${label}) returns 400`, async (t) => {
        if (!cave) return t.skip('no live cave with 2+ photos in this DB');
        const res = await request(app).patch(url()).set('Cookie', adminCookie).send(body);
        assert.equal(res.status, 400);
    });
}

test('unknown cave returns 404', async () => {
    const res = await request(app).patch('/api/admin/caves/NOPE999/thumbnail').set('Cookie', adminCookie).send({ image_id: 1 });
    assert.equal(res.status, 404);
});