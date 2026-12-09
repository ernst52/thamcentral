import express from 'express';
import { conLogin, conLogout } from '../controllers/authController.js';

const router = express.Router();

// POST
router.post('/login', conLogin);
router.post('/logout', conLogout);

export default router;