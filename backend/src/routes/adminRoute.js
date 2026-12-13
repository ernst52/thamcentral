import express from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { conCreateInvite } from '../controllers/adminController.js';

const router = express.Router();

router.use(authMiddleware, requireRole('ADMIN')); // EVERY route in this file = logged in + ADMIN only

// POST
router.post('/invites', conCreateInvite);

export default router;