import express from 'express';
import { conLogin, conLogout, conActivate, conResetPassword, conMe } from '../controllers/authController.js';
import { authMiddleware } from '../middleware/auth.js';
import { limitTries } from '../middleware/rateLimit.js';

const router = express.Router();

// Each route gets its own counter, so a blocked login can still reset the password. Off in tests: they log in many times
const limiter = () => process.env.NODE_ENV === 'test' ? (req, res, next) => next() : limitTries();

// GET
router.get('/me', authMiddleware, conMe); // logged in only; no requireTerms: it's identity, not cave data

// POST
router.post('/login', limiter(), conLogin);
router.post('/logout', conLogout);
router.post('/activate', limiter(), conActivate);
router.post('/reset-password', limiter(), conResetPassword); // FR-05.17, no login needed: they forgot their password

export default router;