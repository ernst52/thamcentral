import multer from 'multer';

const MULTER_MESSAGES = { // multer's own errors have no .status, so they'd become 500
    LIMIT_FILE_SIZE: 'File too large (avatars max 2 MB, cave images max 5 MB, cave maps max 20 MB)',
    LIMIT_FILE_COUNT: 'Only one file per upload',
    LIMIT_UNEXPECTED_FILE: 'Wrong form-data field: use "avatar" for avatars, "image" for cave images, "map" for cave maps'
};

export function errorHandler(err, req, res, next){
    console.error(err.message);

    if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: MULTER_MESSAGES[err.code] || err.message });
    }

    const status = err.status || 500;
    const message = err.message || 'sum ting wong';

    res.status(status).json({ error: message});
}