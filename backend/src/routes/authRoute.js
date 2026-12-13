import express from 'express';
import { conLogin, conLogout, conActivate } from '../controllers/authController.js';

const router = express.Router();

// POST
router.post('/login', conLogin);
router.post('/logout', conLogout);
router.post('/activate', conActivate);

export default router;