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

export const uploadCaveImage = multer({
    storage,
    fileFilter,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 } // 5 MB, one image per request
}).single('image'); // form-data field name must be "image"