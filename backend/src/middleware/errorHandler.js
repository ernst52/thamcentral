import multer from 'multer';

const MULTER_MESSAGES = { // multer's own errors have no .status, so they'd become 500
    LIMIT_FILE_SIZE: 'Image must be 5 MB or smaller',
    LIMIT_FILE_COUNT: 'Only one image per upload',
    LIMIT_UNEXPECTED_FILE: 'Upload the file in the form-data field "image"'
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