import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import pool from '../src/config/db.js';
import { loginAs } from './helpers.js';

const URL = '/api/trips/pdf';
const CODE = 'TESTTRIP1'; // throwaway cave made here, so real caves are never touched
const cookies = {};

// A valid trip to a cave that is not in the system. Far in the future, so callout_at never expires
const TRIP = {
    leader: { name: 'Test Leader', phone: '081-234-5678' },
    members: ['Member One', 'สมาชิก สอง'],
    cave_name: 'Trip test cave',
    cave_location: 'Near the temple, Krabi',
    entry_at: '2099-01-10T09:00',
    exit_at: '2099-01-10T15:00',
    callout_at: '2099-01-10T18:00',
    meeting_point: 'Temple car park',
    emergency_contact: { name: 'Test Contact', phone: '+66 81 234 5678' }
};

// The same trip to a cave that is in the system: send the code instead of the name and location
const SYSTEM_TRIP = { ...TRIP, cave_code: CODE, cave_name: undefined, cave_location: undefined };

const createPdf = (trip = TRIP, cookie = cookies.MEMBER) => request(app).post(URL).set('Cookie', cookie).send(trip);

// A real PDF file always starts with "%PDF-"
function assertPdf(res) {
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^application\/pdf/);
    assert.equal(res.body.subarray(0, 5).toString(), '%PDF-');
}

before(async () => {
    for (const role of ['ADMIN', 'CONTRIBUTOR', 'MEMBER']) cookies[role] = await loginAs(role);
    await pool.query('DELETE FROM caves WHERE cave_code = $1', [CODE]); // leftover from a run that crashed
    await pool.query(
        `INSERT INTO caves (cave_code, cave_name, cave_province, cave_land_status_note) VALUES ($1, 'Trip test cave', 'Krabi', 'Ask the temple first')`,
        [CODE]
    );
});

after(async () => {
    await pool.query('DELETE FROM caves WHERE cave_code = $1', [CODE]);
    await pool.end();
});

test('creating a trip PDF without cookie returns 401 and no data', async () => {
    const res = await request(app).post(URL).send(TRIP);
    assert.equal(res.status, 401);
    assert.deepEqual(Object.keys(res.body), ['error']); // only {error}, nothing else leaks
});

for (const role of ['ADMIN', 'CONTRIBUTOR', 'MEMBER']) {
    test(`${role} can create a trip PDF`, async () => {
        const res = await createPdf(TRIP, cookies[role]);
        assertPdf(res);
        assert.equal(res.headers['cache-control'], 'private, no-store'); // the browser must not keep a copy
        assert.match(res.headers['content-disposition'], /filename="trip-summary-2099-01-10\.pdf"/);
    });
}


// Every land status has its own warning text, so each one must still give a PDF
for (const status of ['OPEN', 'RESTRICTED', 'PERMIT_REQUIRED', 'CLOSED', 'UNKNOWN']) {
    test(`a cave in the system with land status ${status} gives a PDF`, async () => {
        await pool.query('UPDATE caves SET cave_land_status = $1 WHERE cave_code = $2', [status, CODE]);
        assertPdf(await createPdf(SYSTEM_TRIP));
    });
}

test('an unknown or soft deleted cave returns 404', async () => {
    assert.equal((await createPdf({ ...SYSTEM_TRIP, cave_code: 'NOPE999' })).status, 404);

    await pool.query('UPDATE caves SET cave_deleted_at = NOW() WHERE cave_code = $1', [CODE]);
    assert.equal((await createPdf(SYSTEM_TRIP)).status, 404);
});

// undefined = the field is left out of the request
const BAD_TRIPS = [
    [{ leader: undefined }, 'no leader'],
    [{ emergency_contact: { name: 'Test Contact', phone: 'call me' } }, 'phone is not a number'],
    [{ cave_code: CODE }, 'cave code and cave name together'],
    [{ cave_name: undefined, cave_location: undefined }, 'no cave at all'],
    [{ cave_location: undefined }, 'typed cave without a location'],
    [{ entry_at: '2099-02-31T09:00' }, 'date that does not exist'],
    [{ exit_at: '2099-01-10T08:00' }, 'exit before entry'],
    [{ callout_at: '2099-01-10T14:00' }, 'call-out before exit'],
    [{ entry_at: '2020-01-10T09:00', exit_at: '2020-01-10T15:00', callout_at: '2020-01-10T18:00' }, 'call-out in the past'],
    [{ members: Array(31).fill('Member') }, 'more than 30 members']
];

for (const [change, reason] of BAD_TRIPS) {
    test(`bad trip returns 400: ${reason}`, async () => {
        const res = await createPdf({ ...TRIP, ...change });
        assert.equal(res.status, 400);
        assert.deepEqual(Object.keys(res.body), ['error']);
    });
}


// Looks through every row of every table for a piece of text, returns the tables that have it
async function findInDb(text) {
    const { rows: tables } = await pool.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const found = [];
    for (const { table_name } of tables) { // the names come from the DB itself, so it's safe to put them in the query
        const { rows } = await pool.query(`SELECT 1 FROM "${table_name}" AS r WHERE r::text LIKE $1 LIMIT 1`, [`%${text}%`]);
        if (rows.length) found.push(table_name);
    }
    return found;
}

test('trip details are never saved in the database or logged', async (t) => {
    const MARKER = 'Secret-Trip-7391'; // appears nowhere else, so finding it means a trip leaked
    const secretTrip = {
        ...TRIP,
        leader: { ...TRIP.leader, name: MARKER },
        members: [MARKER],
        cave_name: MARKER,
        cave_location: MARKER,
        meeting_point: MARKER,
        emergency_contact: { ...TRIP.emergency_contact, name: MARKER }
    };

    // Catches everything logged during this test. Node puts the real console back afterwards
    const logs = ['log', 'info', 'warn', 'error'].map(method => t.mock.method(console, method, () => {}));

    assertPdf(await createPdf(secretTrip));
    const bad = await createPdf({ ...secretTrip, leader: { name: MARKER, phone: MARKER } }); // errors get logged too
    assert.equal(bad.status, 400);

    const logged = logs.flatMap(log => log.mock.calls).map(call => call.arguments.join(' ')).join('\n');
    assert.match(logged, /must be a phone number/); // proves the logs were really caught
    assert.ok(!logged.includes(MARKER));

    assert.deepEqual(await findInDb(CODE), ['caves']); // proves the search works: it finds the test cave
    assert.deepEqual(await findInDb(MARKER), []);
});