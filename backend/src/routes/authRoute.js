import express from 'express';
import { conLogin, conLogout, conActivate, conResetPassword, conMe } from '../controllers/authController.js';
import { authMiddleware } from '../middleware/auth.js';

const router = express.Router();

// GET
router.get('/me', authMiddleware, conMe); // logged in only; no requireTerms: it's identity, not cave data

// POST
router.post('/login', conLogin);
router.post('/logout', conLogout);
router.post('/activate', conActivate);
router.post('/reset-password', conResetPassword); // FR-05.17, no login needed: they forgot their password

export default router;