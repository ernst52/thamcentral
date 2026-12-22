import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { getCurrentTerms, acceptTerms } from '../src/models/termsModel.js';
import { loginAs } from './helpers.js';

// Throwaway user made here. Not the .env users: profile.test.js and avatar.test.js edit those at the same time
const USERNAME = 'test_public_profile';
const PASSWORD = crypto.randomUUID(); // new one every run, so nobody can log in with it later
const URL = `/api/users/${USERNAME}`;
const CONTACTS = [{ type: 'LINE', value: 'secret-line' }];

// Exact field lists: a field that leaks later makes these tests fail
const BASIC_FIELDS = ['has_avatar', 'user_display_name', 'user_is_public', 'user_username'];
const FULL_FIELDS = [...BASIC_FIELDS, 'user_bio', 'user_contacts', 'user_created_at', 'user_role', 'visit_stats'].sort();
const ADMIN_FIELDS = [...FULL_FIELDS, 'user_id', 'user_status'].sort();

let ownerCookie;  // the throwaway user, looking at their own page
let memberCookie; // another member
let adminCookie;

const view = (cookie, url = URL) => request(app).get(url).set('Cookie', cookie);
const setPublic = (isPublic) => pool.query('UPDATE users SET user_is_public = $1 WHERE user_username = $2', [isPublic, USERNAME]);
const setStatus = (status) => pool.query('UPDATE users SET user_status = $1 WHERE user_username = $2', [status, USERNAME]);
const deleteUser = () => pool.query('DELETE FROM users WHERE user_username = $1', [USERNAME]); // terms acceptance goes too (ON DELETE CASCADE)

async function assertFields(cookie, fields) {
    const res = await view(cookie);
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body.data).sort(), fields);
    return res.body.data;
}

before(async () => {
    memberCookie = await loginAs('MEMBER');
    adminCookie = await loginAs('ADMIN');

    await deleteUser(); // leftover from a run that crashed
    const result = await pool.query(
        `INSERT INTO users (user_username, user_display_name, user_password_hash, user_status, user_bio, user_contacts)
         VALUES ($1, 'Profile Test', $2, 'ACTIVE', 'secret bio', $3)
         RETURNING user_id`,
        [USERNAME, await bcrypt.hash(PASSWORD, 10), JSON.stringify(CONTACTS)]
    );
    await acceptTerms(result.rows[0].user_id, (await getCurrentTerms()).terms_id); // or every request answers 403

    const login = await request(app).post('/api/auth/login').send({ username: USERNAME, password: PASSWORD });
    assert.equal(login.status, 200);
    ownerCookie = login.headers['set-cookie'].find(c => c.startsWith('jwt=')).split(';')[0];
});

after(async () => {
    await deleteUser();
    await pool.end();
});

// "Public" means other members, never logged-out visitors
test('a public profile without cookie returns 401 and no data', async () => {
    await setPublic(true);
    const res = await request(app).get(URL);
    assert.equal(res.status, 401);
    assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
});

test('public profile: another member sees bio, contacts and visit totals, but no id or status', async () => {
    await setPublic(true);
    const profile = await assertFields(memberCookie, FULL_FIELDS);
    assert.equal(profile.user_bio, 'secret bio');
    assert.deepEqual(profile.user_contacts, CONTACTS);
    assert.deepEqual(profile.visit_stats, { total_visits: 0, total_caves: 0 }); // two numbers only: no dates or notes
});

test('private profile: another member only sees the name and avatar', async () => {
    await setPublic(false);
    const profile = await assertFields(memberCookie, BASIC_FIELDS);
    assert.equal(profile.user_display_name, 'Profile Test');
    assert.equal(profile.user_is_public, false);
});

test('private profile: the owner and an admin still see everything', async () => {
    await setPublic(false);
    await assertFields(ownerCookie, FULL_FIELDS);
    await assertFields(adminCookie, ADMIN_FIELDS);
});

test('accounts that are not ACTIVE look missing to members, admins still see them', async () => {
    await setPublic(true); // public, so only the status can be what hides it
    try {
        for (const status of ['PENDING', 'SUSPENDED', 'REVOKED']) {
            await setStatus(status);
            const res = await view(memberCookie);
            assert.equal(res.status, 404, status);
            assert.deepEqual(res.body, (await view(memberCookie, '/api/users/no_such_user_here')).body); // same answer as a username that doesn't exist

            assert.equal((await assertFields(adminCookie, ADMIN_FIELDS)).user_status, status);
        }
    } finally {
        await setStatus('ACTIVE'); // even if an assert fails, so the other tests aren't affected
    }
});

test('/me is still the own profile, not a user called "me"', async () => {
    const res = await view(ownerCookie, '/api/users/me');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user_username, USERNAME);
});