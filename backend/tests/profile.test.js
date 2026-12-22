import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const URL = '/api/users/me';
let cookie;
let original; // the test member's real profile, put back at the end

before(async () => {
    cookie = await loginAs('MEMBER');
    const result = await pool.query(
        `SELECT user_id, user_display_name, user_bio, user_is_public, user_contacts
         FROM users WHERE user_username = $1`,
        [process.env.TEST_MEMBER_USER]
    );
    original = result.rows[0];
});

// Put the profile back the way it was, then close the DB pool
after(async () => {
    if (original) {
        await pool.query(
            `UPDATE users SET user_display_name = $1, user_bio = $2, user_is_public = $3, user_contacts = $4
             WHERE user_id = $5`,
            [original.user_display_name, original.user_bio, original.user_is_public, JSON.stringify(original.user_contacts), original.user_id]
        );
    }
    await pool.end();
});

// "Public" profile means other members, never logged-out visitors
for (const method of ['get', 'patch']) {
    test(`${method.toUpperCase()} ${URL} without cookie returns 401 and no data`, async () => {
        const res = await request(app)[method](URL);
        assert.equal(res.status, 401);
        assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
    });
}

test('member gets their own profile, without the password hash', async () => {
    const res = await request(app).get(URL).set('Cookie', cookie);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user_id, original.user_id);
    assert.ok(Array.isArray(res.body.data.user_contacts));
    assert.ok(!('user_password_hash' in res.body.data));
});

test('edits are saved, and fields not sent stay the same', async () => {
    const contacts = [{ type: 'LINE', value: 'test-line' }, { type: 'PHONE', value: '081-234-5678' }];
    const first = await request(app).patch(URL).set('Cookie', cookie).send({ user_bio: '  test bio  ', user_contacts: contacts });
    assert.equal(first.status, 200);

    const second = await request(app).patch(URL).set('Cookie', cookie).send({ user_is_public: false });
    assert.equal(second.status, 200);

    const res = await request(app).get(URL).set('Cookie', cookie); // read again, so we know it's really in the DB
    assert.equal(res.body.data.user_bio, 'test bio'); // trimmed by Joi
    assert.deepEqual(res.body.data.user_contacts, contacts);
    assert.equal(res.body.data.user_is_public, false);
});

test('empty list removes all contacts', async () => {
    const res = await request(app).patch(URL).set('Cookie', cookie).send({ user_contacts: [] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.user_contacts, []);
});

// Bad bodies never reach the DB. user_role matters most: nobody can make themselves admin
const BAD_BODIES = [
    ['user_role', { user_role: 'ADMIN' }],
    ['user_username', { user_username: 'newname' }],
    ['nothing to change', {}],
    ['empty display name', { user_display_name: '   ' }],
    ['bio too long', { user_bio: 'a'.repeat(501) }],
    ['unknown contact type', { user_contacts: [{ type: 'FAX', value: '1' }] }],
    ['contact without a value', { user_contacts: [{ type: 'LINE' }] }],
];

for (const [label, body] of BAD_BODIES) {
    test(`bad body (${label}) returns 400`, async () => {
        const res = await request(app).patch(URL).set('Cookie', cookie).send(body);
        assert.equal(res.status, 400);
    });
}