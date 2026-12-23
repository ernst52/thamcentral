import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// backend/uploads/caves: outside ../frontend, so express.static can never serve it (NFR-07, CON-06)
export const CAVE_IMAGE_DIR = path.join(__dirname, '../../uploads/caves');
fs.mkdirSync(CAVE_IMAGE_DIR, { recursive: true }); // create on startup if missing, does nothing if it exists

const ALLOWED = { // mime → extension, anything else is refused
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
};

const storage = multer.diskStorage({
    destination: CAVE_IMAGE_DIR,
    filename: (req, file, cb) => {
        // random name: no user filename on disk (path tricks like ../../ and PDPA leaks both gone)
        cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED[file.mimetype]);
    }
});

function fileFilter(req, file, cb) {
    if (!ALLOWED[file.mimetype]) {
        const err = new Error('Only JPEG, PNG or WEBP images are allowed');
        err.status = 400;
        return cb(err); // multer stops, file is never written
    }
    cb(null, true);
}


// The browser only claims a type, the first bytes of the file show what it really is
const SIGNATURES = {
    'image/jpeg': start => start.toString('hex', 0, 3) === 'ffd8ff',
    'image/png': start => start.toString('hex', 0, 8) === '89504e470d0a1a0a',
    'image/webp': start => start.toString('latin1', 0, 4) === 'RIFF' && start.toString('latin1', 8, 12) === 'WEBP',
    'application/pdf': start => start.toString('latin1', 0, 5) === '%PDF-'
};

// Runs after multer, when the file is on disk. Refused files are deleted again
async function checkFileType(req, res, next) {
    if (!req.file) return next(); // the service answers "file is required"

    try {
        const start = Buffer.alloc(12); // 12 bytes is enough for every type above
        const handle = await fs.promises.open(req.file.path, 'r');
        try {
            await handle.read(start, 0, 12, 0);
        } finally {
            await handle.close(); // Windows can't delete a file that is still open
        }

        if (SIGNATURES[req.file.mimetype](start)) return next();

        await fs.promises.unlink(req.file.path);
        const err = new Error('The file content does not match its type. Save it again as a real JPEG, PNG, WEBP or PDF');
        err.status = 400;
        next(err);
    } catch (err) {
        next(err);
    }
}

export const uploadCaveImage = [multer({
    storage,
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 } // 5 MB, one image per request
}).single('image'), checkFileType]; // form-data field name must be "image"

// CAVE MAPS (FR-06.04): one per cave, images or PDF, bigger limit because surveys are large
export const CAVE_MAP_DIR = path.join(__dirname, '../../uploads/maps');
fs.mkdirSync(CAVE_MAP_DIR, { recursive: true });

const MAP_ALLOWED = {
    ...ALLOWED,                 // jpeg, png, webp
    'application/pdf': '.pdf'
};

const mapStorage = multer.diskStorage({
    destination: CAVE_MAP_DIR,
    filename: (req, file, cb) => {
        cb(null, crypto.randomBytes(16).toString('hex') + MAP_ALLOWED[file.mimetype]);
    }
});

function mapFileFilter(req, file, cb) {
    if (!MAP_ALLOWED[file.mimetype]) {
        const err = new Error('Only JPEG, PNG, WEBP or PDF maps are allowed');
        err.status = 400;
        return cb(err);
    }
    cb(null, true);
}

export const CAVE_MAP_MAX_MB = 20;

export const uploadCaveMap = [multer({
    storage: mapStorage,
    fileFilter: mapFileFilter,
    limits: { fileSize: CAVE_MAP_MAX_MB * 1024 * 1024, files: 1 }
}).single('map'), checkFileType]; // form-data field name must be "map"

// AVATARS: one per user, small limit because they're only shown small
export const AVATAR_DIR = path.join(__dirname, '../../uploads/avatars');
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const avatarStorage = multer.diskStorage({
    destination: AVATAR_DIR,
    filename: (req, file, cb) => {
        cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED[file.mimetype]);
    }
});

export const uploadAvatar = [multer({
    storage: avatarStorage,
    fileFilter, // same rule as cave images: JPEG, PNG or WEBP
    limits: { fileSize: 2 * 1024 * 1024, files: 1 } // 2 MB
}).single('avatar'), checkFileType]; // form-data field name must be "avatar"