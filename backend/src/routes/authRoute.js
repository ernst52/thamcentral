import express from 'express';
import { conLogin, conLogout, conActivate, conResetPassword } from '../controllers/authController.js';
const router = express.Router();

// POST
router.post('/login', conLogin);
router.post('/logout', conLogout);
router.post('/activate', conActivate);
router.post('/reset-password', conResetPassword); // FR-05.17, no login needed: they forgot their password

export default router;