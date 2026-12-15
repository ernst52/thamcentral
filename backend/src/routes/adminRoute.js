import express from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { conCreateInvite, conListUsers, conUpdateStatus, conUpdateRole, conIssueResetCode, conRevokeCodes } from '../controllers/adminController.js';
import { uploadCaveImage } from '../middleware/upload.js';
import { conUploadCaveImage } from '../controllers/adminController.js';
import { conDeleteCaveImage } from '../controllers/adminController.js';

const router = express.Router();

router.use(authMiddleware, requireRole('ADMIN')); // EVERY route in this file = logged in + ADMIN only

// GET
router.get('/users', conListUsers);

// POST
router.post('/invites', conCreateInvite);
router.post('/users/:id/reset-code', conIssueResetCode); // FR-05.17
router.post('/caves/:code/images', uploadCaveImage, conUploadCaveImage); // NFR-07: multer runs AFTER auth + ADMIN check, so strangers can't even write a file

// PATCH
router.patch('/users/:id/status', conUpdateStatus);
router.patch('/users/:id/role', conUpdateRole);
router.patch('/users/:id/codes/revoke', conRevokeCodes); // FR-05.18

// DELETE
router.delete('/images/:id', conDeleteCaveImage); // hard delete: row + file

export default router;