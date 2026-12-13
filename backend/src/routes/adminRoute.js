import express from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { conCreateInvite, conListUsers, conUpdateStatus, conUpdateRole } from '../controllers/adminController.js';

const router = express.Router();

router.use(authMiddleware, requireRole('ADMIN')); // EVERY route in this file = logged in + ADMIN only

// GET
router.get('/users', conListUsers);

// POST
router.post('/invites', conCreateInvite);

// PATCH
router.patch('/users/:id/status', conUpdateStatus);
router.patch('/users/:id/role', conUpdateRole);

export default router;