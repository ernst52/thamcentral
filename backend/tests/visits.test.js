import { test, before, after } from 'node:test'; // Node's built-in test runner, no Jest
import assert from 'node:assert/strict'; // Built-in asserts, strict = uses === not ==
import request from 'supertest'; // Sends fake HTTP requests straight into app, no port needed
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const URL = '/api/users/me/visits';
const DATE = '2020-02-29'; // leap day, a real date

let ownerCookie; // the member logs the visits
let otherCookie; // the contributor must never see or delete them
let caveCode;    // any live cave
const createdIds = []; // every visit made here, deleted at the end so real visits are never touched

const addVisit = (body = {}, cookie = ownerCookie) =>
    request(app).post(URL).set('Cookie', cookie).send({ cave_code: caveCode, visit_date: DATE, ...body });

// Same as addVisit, but it must work, and the visit gets cleaned up at the end
async function addVisitOk(body, cookie) {
    const res = await addVisit(body, cookie);
    assert.equal(res.status, 201);
    createdIds.push(res.body.data.visit_id);
    return res.body.data;
}

async function getVisitIds(cookie) {
    const res = await request(app).get(URL).set('Cookie', cookie);
    assert.equal(res.status, 200);
    return res.body.data.map(v => v.visit_id);
}

before(async () => {
    ownerCookie = await loginAs('MEMBER');
    otherCookie = await loginAs('CONTRIBUTOR');
    const result = await pool.query('SELECT cave_code FROM caves WHERE cave_deleted_at IS NULL AND cave_code IS NOT NULL ORDER BY cave_id LIMIT 1');
    caveCode = result.rows[0].cave_code;
});

after(async () => {
    await pool.query('DELETE FROM cave_visits WHERE visit_id = ANY($1::int[])', [createdIds]);
    await pool.end();
});

for (const [method, url] of [['get', URL], ['post', URL], ['delete', `${URL}/1`]]) {
    test(`${method.toUpperCase()} ${url} without cookie returns 401 and no data`, async () => {
        const res = await request(app)[method](url);
        assert.equal(res.status, 401);
        assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
    });
}

test('a visit is saved with the exact date sent, and the same visit twice is allowed', async () => {
    const first = await addVisitOk({ visit_note: '  low water  ' });
    const second = await addVisitOk();
    assert.equal(first.visit_date, DATE); // not shifted a day by timezones
    assert.equal(first.visit_note, 'low water'); // trimmed by Joi
    assert.equal(first.cave_code, caveCode);
    assert.equal(second.visit_note, null);
    assert.notEqual(first.visit_id, second.visit_id);

    const ids = await getVisitIds(ownerCookie);
    assert.ok(ids.includes(first.visit_id) && ids.includes(second.visit_id));
});

test('another member cannot see or delete the visit, the owner can', async () => {
    const { visit_id } = await addVisitOk();

    assert.ok(!(await getVisitIds(otherCookie)).includes(visit_id));

    const stolen = await request(app).delete(`${URL}/${visit_id}`).set('Cookie', otherCookie);
    assert.equal(stolen.status, 404);
    assert.ok((await getVisitIds(ownerCookie)).includes(visit_id)); // still there

    const own = await request(app).delete(`${URL}/${visit_id}`).set('Cookie', ownerCookie);
    assert.equal(own.status, 200);
    assert.ok(!(await getVisitIds(ownerCookie)).includes(visit_id)); // really gone
});

// Bad bodies never reach the DB. visit_user_id matters most: nobody can log a visit as someone else
const BAD_BODIES = [
    ['visit_user_id', { visit_user_id: 1 }],
    ['no cave code', { cave_code: undefined }], // undefined is dropped from the JSON, so the field is missing
    ['no date', { visit_date: undefined }],
    ['date that does not exist', { visit_date: '2026-02-31' }],
    ['wrong date format', { visit_date: '22/12/2026' }],
    ['future date', { visit_date: '2999-01-01' }],
    ['note too long', { visit_note: 'a'.repeat(501) }],
];

for (const [label, body] of BAD_BODIES) {
    test(`bad visit (${label}) returns 400`, async () => {
        const res = await addVisit(body);
        assert.equal(res.status, 400);
    });
}

test('visit to a cave that does not exist returns 404', async () => {
    const res = await addVisit({ cave_code: 'NOPE999' });
    assert.equal(res.status, 404);
});

test('bad visit ids return 400', async () => {
    for (const id of ['abc', '1abc', '0', '-1', '1.5', '99999999999']) {
        const res = await request(app).delete(`${URL}/${id}`).set('Cookie', ownerCookie);
        assert.equal(res.status, 400, `id ${id}`);
    }
});

test('a repeat visit adds to the visit totals, not to the visitors or caves', async () => {
    const getCaveTotals = async () => (await request(app).get(`/api/cave/${caveCode}`).set('Cookie', otherCookie)).body.data.visits;
    const getStats = async () => (await request(app).get('/api/users/me').set('Cookie', ownerCookie)).body.data.visit_stats;

    await addVisitOk(); // the owner now has at least one visit to this cave
    const totalsBefore = await getCaveTotals();
    const statsBefore = await getStats();

    await addVisitOk(); // the repeat
    // deepEqual also proves the cave page gets these two numbers and nothing else: no dates, notes or names
    assert.deepEqual(await getCaveTotals(), {
        total_visits: totalsBefore.total_visits + 1,
        total_visitors: totalsBefore.total_visitors
    });
    assert.deepEqual(await getStats(), {
        total_visits: statsBefore.total_visits + 1,
        total_caves: statsBefore.total_caves
    });
});