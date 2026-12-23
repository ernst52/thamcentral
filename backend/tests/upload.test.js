import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import request from 'supertest';
import { uploadCaveImage, uploadCaveMap, CAVE_IMAGE_DIR, CAVE_MAP_DIR } from '../src/middleware/upload.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

// A tiny app with only the upload code: no login, no DB, and an accepted file is deleted right away
const app = express();
const accept = (req, res) => {
    fs.rmSync(req.file.path);
    res.sendStatus(200);
};
app.post('/image', uploadCaveImage, accept);
app.post('/map', uploadCaveMap, accept);
app.use(errorHandler);

const send = (field, bytes, contentType) =>
    request(app).post(`/${field}`).attach(field, bytes, { filename: 'file', contentType });

// Only the first bytes matter for the check
const START = {
    'image/jpeg': Buffer.from('ffd8ffe000104a464946', 'hex'),
    'image/png': Buffer.from('89504e470d0a1a0a', 'hex'),
    'image/webp': Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'),
    'application/pdf': Buffer.from('%PDF-1.4')
};

for (const [type, bytes] of Object.entries(START)) {
    test(`a map that really is ${type} is accepted`, async () => {
        assert.equal((await send('map', bytes, type)).status, 200);
    });

    test(`a text file pretending to be ${type} is refused and deleted`, async () => {
        const filesBefore = fs.readdirSync(CAVE_MAP_DIR);
        const res = await send('map', Buffer.from('just some text'), type);
        assert.equal(res.status, 400);
        assert.match(res.body.error, /does not match its type/);
        assert.deepEqual(fs.readdirSync(CAVE_MAP_DIR), filesBefore);
    });
}

test('a cave photo with the wrong type is refused and deleted, even if it is a real image', async () => {
    const filesBefore = fs.readdirSync(CAVE_IMAGE_DIR);
    assert.equal((await send('image', START['image/webp'], 'image/jpeg')).status, 400);
    assert.deepEqual(fs.readdirSync(CAVE_IMAGE_DIR), filesBefore);
});