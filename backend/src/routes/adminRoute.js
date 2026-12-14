import express from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { conCreateInvite, conListUsers, conUpdateStatus, conUpdateRole, conIssueResetCode, conRevokeCodes } from '../controllers/adminController.js';

const router = express.Router();

router.use(authMiddleware, requireRole('ADMIN')); // EVERY route in this file = logged in + ADMIN only

// GET
router.get('/users', conListUsers);

// POST
router.post('/invites', conCreateInvite);
router.post('/users/:id/reset-code', conIssueResetCode); // FR-05.17

// PATCH
router.patch('/users/:id/status', conUpdateStatus);
router.patch('/users/:id/role', conUpdateRole);
router.patch('/users/:id/codes/revoke', conRevokeCodes); // FR-05.18

export default router;