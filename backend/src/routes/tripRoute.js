import express from 'express';
import { validate } from '../middleware/validate.js';
import { createTripPdfSchema } from '../validators/tripValidator.js';
import { conCreateTripPdf } from '../controllers/tripController.js';

const router = express.Router(); // authMiddleware + requireTerms run before this, in app.js

// POST, not GET: names and phone numbers belong in the body, a URL would end up in logs and browser history
router.post('/pdf', validate(createTripPdfSchema), conCreateTripPdf); // FR-07.01: no requireRole, every member can make one

export default router;