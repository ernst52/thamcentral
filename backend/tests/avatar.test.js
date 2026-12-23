import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { AVATAR_DIR } from '../src/middleware/upload.js';
import { loginAs } from './helpers.js';

const URL = '/api/users/me/avatar';
const VIEW_URL = `/api/users/${encodeURIComponent(process.env.TEST_CONTRIBUTOR_USER)}/avatar`;

// Smallest real PNG (1x1 pixel), so no picture file is needed in the repo
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

let ownerCookie;  // the contributor owns the avatar. Not the member: profile.test.js edits that one at the same time
let viewerCookie; // the member only looks at it
let original;     // the contributor's real avatar columns, put back at the end

async function getAvatarRow() {
    const result = await pool.query(
        `SELECT user_id, user_avatar_filename, user_avatar_mime, user_is_public
         FROM users WHERE user_username = $1`,
        [process.env.TEST_CONTRIBUTOR_USER]
    );
    return result.rows[0];
}

const onDisk = (filename) => fs.existsSync(path.join(AVATAR_DIR, filename));

const upload = (file = PNG, options = { filename: 'me.png', contentType: 'image/png' }) =>
    request(app).post(URL).set('Cookie', ownerCookie).attach('avatar', file, options);

before(async () => {
    ownerCookie = await loginAs('CONTRIBUTOR');
    viewerCookie = await loginAs('MEMBER');
    original = await getAvatarRow();

    // Start with no avatar. Only the columns are cleared, so a real picture stays safe on disk. Private, to test that others still see it
    await pool.query(
        `UPDATE users SET user_avatar_filename = NULL, user_avatar_mime = NULL, user_is_public = FALSE
         WHERE user_id = $1`,
        [original.user_id]
    );
});

// Remove a leftover test picture (if a test failed halfway), put the real values back, then close the DB pool
after(async () => {
    if (original) {
        const { user_avatar_filename: leftover } = await getAvatarRow();
        if (leftover && leftover !== original.user_avatar_filename) {
            fs.rmSync(path.join(AVATAR_DIR, leftover), { force: true });
        }
        await pool.query(
            `UPDATE users SET user_avatar_filename = $1, user_avatar_mime = $2, user_is_public = $3
             WHERE user_id = $4`,
            [original.user_avatar_filename, original.user_avatar_mime, original.user_is_public, original.user_id]
        );
    }
    await pool.end();
});

for (const [method, url] of [['post', URL], ['delete', URL], ['get', VIEW_URL]]) {
    test(`${method.toUpperCase()} avatar without cookie returns 401 and no data`, async () => {
        const res = await request(app)[method](url);
        assert.equal(res.status, 401);
        assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
    });
}

test('no avatar yet: view and delete return 404', async () => {
    const view = await request(app).get(VIEW_URL).set('Cookie', viewerCookie);
    assert.equal(view.status, 404);

    const del = await request(app).delete(URL).set('Cookie', ownerCookie);
    assert.equal(del.status, 404);
});

test('upload works, and another member sees the picture even on a private profile', async () => {
    const res = await upload();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { has_avatar: true }); // no filename

    const me = await request(app).get('/api/users/me').set('Cookie', ownerCookie);
    assert.equal(me.body.data.has_avatar, true);
    assert.ok(!('user_avatar_filename' in me.body.data));

    const view = await request(app).get(VIEW_URL).set('Cookie', viewerCookie);
    assert.equal(view.status, 200);
    assert.equal(view.headers['content-type'], 'image/png');
    assert.equal(view.headers['cache-control'], 'private, no-store');
    assert.deepEqual(view.body, PNG); // exactly the bytes that were uploaded
});

test('replacing deletes the old file', async () => {
    await upload();
    const { user_avatar_filename: oldFile } = await getAvatarRow();

    const res = await upload();
    assert.equal(res.status, 200);
    const { user_avatar_filename: newFile } = await getAvatarRow();

    assert.notEqual(newFile, oldFile);
    assert.equal(onDisk(oldFile), false);
    assert.equal(onDisk(newFile), true);
});

test('delete removes the file and clears has_avatar', async () => {
    await upload();
    const { user_avatar_filename: file } = await getAvatarRow();

    const res = await request(app).delete(URL).set('Cookie', ownerCookie);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { has_avatar: false });
    assert.equal(onDisk(file), false);
});

test('wrong type, too large and missing file return 400 and save nothing', async () => {
    const filesBefore = fs.readdirSync(AVATAR_DIR);

    const pdf = await upload(Buffer.from('%PDF-1.4'), { filename: 'me.pdf', contentType: 'application/pdf' });
    assert.equal(pdf.status, 400);

    const fake = await upload(Buffer.from('just some text')); // says it's a PNG
    assert.equal(fake.status, 400);
    assert.match(fake.body.error, /does not match its type/);
    const tooLarge = await upload(Buffer.alloc(2 * 1024 * 1024 + 1));
    assert.equal(tooLarge.status, 400);
    assert.match(tooLarge.body.error, /avatars max 2 MB/);

    const missing = await request(app).post(URL).set('Cookie', ownerCookie);
    assert.equal(missing.status, 400);

    assert.deepEqual(fs.readdirSync(AVATAR_DIR), filesBefore);
});