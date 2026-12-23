import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { limitTries } from '../src/middleware/rateLimit.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

// The real login has the limiter off during tests, so this is a tiny app with a pretend login. No DB needed
function makeLogin(options) {
    const app = express();
    app.use(express.json());
    app.post('/login', limitTries(options), (req, res) => res.sendStatus(req.body.password === 'right' ? 200 : 401));
    app.use(errorHandler);
    return (username, password = 'wrong') => request(app).post('/login').send({ username, password });
}

test('5 wrong passwords are allowed, the 6th try is blocked for 15 minutes', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); // a pretend clock, so nobody waits 15 minutes
    const login = makeLogin();

    for (let i = 0; i < 5; i++) assert.equal((await login('jeb')).status, 401);

    const blocked = await login('jeb');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers['retry-after'], '900'); // seconds
    assert.deepEqual(blocked.body, { error: 'Too many attempts. Try again in 15 minutes' });

    assert.equal((await login('jeb', 'right')).status, 429); // the right password doesn't get through either
    assert.equal((await login(' JEB ')).status, 429); // same user, typed differently
    assert.equal((await login('steve', 'right')).status, 200); // others on the same Wi-Fi are fine

    t.mock.timers.tick(15 * 60 * 1000);
    assert.equal((await login('jeb', 'right')).status, 200);
});

test('wrong passwords are forgotten after a minute', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const login = makeLogin();

    for (let i = 0; i < 5; i++) await login('jeb');
    t.mock.timers.tick(60 * 1000);
    assert.equal((await login('jeb')).status, 401); // not 429
});

test('successful logins do not count', async () => {
    const login = makeLogin();
    for (let i = 0; i < 10; i++) assert.equal((await login('jeb', 'right')).status, 200);
});

test('one IP trying many usernames is blocked', async () => {
    const login = makeLogin({ maxPerIp: 3 });
    for (const username of ['a', 'b', 'c']) assert.equal((await login(username)).status, 401);
    assert.equal((await login('d')).status, 429);
});