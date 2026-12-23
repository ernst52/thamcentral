import { test, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

// Close DB pool when this file is done, otherwise the test process waits ~10s for idle connections
after(() => pool.end());

// NFR-07: no cave data before login
test('GET /api/cave without cookie returns 401', async () => {
    const res = await request(app).get('/api/cave');
    assert.equal(res.status, 401);
    assert.ok(res.body.error); // errorHandler always sends {error}
});

// NFR-01: fake or tampered JWT is rejected
test('GET /api/cave with a fake jwt cookie returns 401', async () => {
    const res = await request(app)
        .get('/api/cave')
        .set('Cookie', 'jwt=not.a.real.token');
    assert.equal(res.status, 401);
});

// Sanity check: a logged-in member who accepted terms can see caves
test('logged-in member can GET /api/cave', async () => {
    const cookie = await loginAs('MEMBER');
    const res = await request(app).get('/api/cave').set('Cookie', cookie);
    assert.equal(res.status, 200);
});

// NFR-07: every private route refuses strangers. Auth runs before anything else,
// so the cave code / id doesn't need to exist, the answer is 401 either way.
const PRIVATE_ROUTES = [
    ['get', '/api/cave/map'],
    ['get', '/api/cave/provinces'],
    ['get', '/api/cave/TT0001'],
    ['get', '/api/cave/TT0001/map'],          // survey map file
    ['get', '/api/cave/TT0001/changelog'],
    ['get', '/api/cave/images/1'],            // cave photo file
    ['get', '/api/requests/images/1'],        // request photo file
    ['get', '/api/auth/me'],
    ['get', '/api/admin/users'],
    ['get', '/api/admin/requests'],
    ['post', '/api/requests'],                // contributor proposal
    ['post', '/api/admin/caves'],
    ['post', '/api/admin/caves/TT0001/images'], // multer must not even run
    ['delete', '/api/admin/caves/TT0001'],
];

for (const [method, path] of PRIVATE_ROUTES) {
    test(`${method.toUpperCase()} ${path} without cookie returns 401 and no data`, async () => {
        const res = await request(app)[method](path);
        assert.equal(res.status, 401);
        assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
    });
}

// Helmet sets these on EVERY response (it's the first app.use), so even a 401 carries them
test('security headers are set (Helmet)', async () => {
    const res = await request(app).get('/api/cave'); // any route works, 401 is fine

    const csp = res.headers['content-security-policy'];
    assert.ok(csp, 'CSP header missing');
    assert.match(csp, /script-src 'self' https:\/\/unpkg\.com/); // no inline scripts allowed
    assert.ok(!csp.includes("script-src 'self' 'unsafe-inline'"), 'inline scripts must stay blocked');
    assert.match(csp, /frame-ancestors 'self'/); // can't be put in someone else's iframe (clickjacking)

    assert.equal(res.headers['x-content-type-options'], 'nosniff'); // browser won't guess file types
    assert.equal(res.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(res.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.equal(res.headers['x-powered-by'], undefined); // don't advertise Express
});

test('search engines are told not to list pages or the API', async () => {
    for (const url of ['/pages_html/homepage.html', '/api/cave']) {
        const res = await request(app).get(url);
        assert.equal(res.headers['x-robots-tag'], 'noindex, nofollow', url);
    }

    const robots = await request(app).get('/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.text, /Disallow: \/api\//);
});