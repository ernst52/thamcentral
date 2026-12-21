import { test, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';

// Close DB pool when this file is done
after(() => pool.end());

// Login must not reveal which usernames exist: unknown user and wrong password look the same
test('unknown username and wrong password give the same 401 + message', async () => {
    const unknown = await request(app)
        .post('/api/auth/login')
        .send({ username: 'no_such_user_xyz', password: 'whatever123' });
    const wrongPass = await request(app)
        .post('/api/auth/login')
        .send({ username: process.env.TEST_MEMBER_USER, password: 'definitely-wrong-123' });

    assert.equal(unknown.status, 401);
    assert.equal(wrongPass.status, 401);
    assert.equal(unknown.body.error, wrongPass.body.error); // same text, no hint
    assert.equal(wrongPass.headers['set-cookie'], undefined); // no cookie on failed login
});

test('login with missing fields returns 400', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'admin' });
    assert.equal(res.status, 400);
});

// NFR-01: token only lives in an httpOnly cookie, never in the body; hash never leaves the server
test('successful login sets httpOnly jwt cookie and hides token + hash', async () => {
    const res = await request(app)
        .post('/api/auth/login')
        .send({ username: process.env.TEST_MEMBER_USER, password: process.env.TEST_MEMBER_PASS });

    assert.equal(res.status, 200);
    const jwtCookie = res.headers['set-cookie'].find(c => c.startsWith('jwt='));
    assert.ok(jwtCookie, 'jwt cookie should be set');
    assert.match(jwtCookie, /HttpOnly/i);
    assert.match(jwtCookie, /SameSite=Lax/i); // dev setting; 'None' + Secure in production

    const body = JSON.stringify(res.body);
    assert.ok(!body.includes('user_password_hash'), 'hash must not be in response');
    assert.ok(!body.includes(jwtCookie.split(';')[0].slice(4)), 'token must not be in response body');
});