import express from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { conGetTerms, conAcceptTerms } from '../controllers/termsController.js';

const router = express.Router();

router.use(authMiddleware); // must be logged in, but NOT require terms (or you could never accept them lol)

// GET
router.get('/', conGetTerms);

// POST
router.post('/accept', conAcceptTerms);

export default router;