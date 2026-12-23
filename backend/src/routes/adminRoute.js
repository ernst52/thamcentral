import express from 'express';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { conCreateInvite, conListUsers, conUpdateStatus, conUpdateRole, conIssueResetCode, conRevokeCodes, conGetStats } from '../controllers/adminController.js';
import { uploadCaveImage, uploadCaveMap } from '../middleware/upload.js';
import { conUploadCaveImage } from '../controllers/adminController.js';
import { conDeleteCaveImage } from '../controllers/adminController.js';
import { conCreateCave, conUpdateCave, conDeleteCave, conUploadCaveMap, conDeleteCaveMap, conSetCaveThumbnail, conAddBeginnerRecommendation, conRemoveBeginnerRecommendation, conListAdminCaves, conRestoreCave } from '../controllers/adminController.js';
import { validate } from '../middleware/validate.js';
import { createCaveSchema, updateCaveSchema } from '../validators/caveValidator.js';
import { conListChangeRequests, conGetChangeRequest, conRejectRequest, conApproveRequest, checkRequestId } from '../controllers/changeRequestController.js';
import { rejectRequestSchema, approveRequestSchema } from '../validators/changeRequestValidator.js';

const router = express.Router();

router.use(authMiddleware, requireRole('ADMIN')); // EVERY route in this file = logged in + ADMIN only

// GET
router.get('/stats', conGetStats); // dashboard numbers: caves, users by status, pending requests
router.get('/users', conListUsers);
router.get('/caves', conListAdminCaves); // ?status=LIVE (default) | DELETED | ALL, &search= name or code, &pageSize= &currentPage=
router.get('/requests', conListChangeRequests); // FR-06.09: ?status=PENDING (default) | APPROVED | REJECTED | ALL
router.get('/requests/:id', checkRequestId, conGetChangeRequest); // FR-06.09: proposal + current cave + image ids

// POST
router.post('/invites', conCreateInvite);
router.post('/users/:id/reset-code', conIssueResetCode); // FR-05.17
router.post('/caves/:code/images', uploadCaveImage, conUploadCaveImage); // NFR-07: multer runs AFTER auth + ADMIN check, so strangers can't even write a file
router.post('/caves/:code/map', uploadCaveMap, conUploadCaveMap); // FR-06.04: one map per cave, uploading again replaces it
router.post('/caves', validate(createCaveSchema), conCreateCave); // FR-06.01: auth + ADMIN (router.use) → Joi → controller
router.post('/caves/:code/recommendation', conAddBeginnerRecommendation); // F-04: put a cave on the homepage beginner list, no body

// PATCH
router.patch('/users/:id/status', conUpdateStatus);
router.patch('/users/:id/role', conUpdateRole);
router.patch('/users/:id/codes/revoke', conRevokeCodes); // FR-05.18
router.patch('/caves/:code', validate(updateCaveSchema), conUpdateCave); // FR-06.02: partial update, code can't change
router.patch('/caves/:code/thumbnail', conSetCaveThumbnail); // { image_id } of this cave's photo, or null = auto (oldest photo)
router.patch('/caves/:code/restore', conRestoreCave); // undo a soft delete, no body
router.patch('/requests/:id/reject', checkRequestId, validate(rejectRequestSchema), conRejectRequest); // FR-06.11: reason required, cave not touched
router.patch('/requests/:id/approve', checkRequestId, validate(approveRequestSchema), conApproveRequest); // FR-06.10: cave_code in the body only for ADD

// DELETE
router.delete('/images/:id', conDeleteCaveImage); // hard delete: row + file
router.delete('/caves/:code', conDeleteCave); // FR-06.03: soft delete, no body so no Joi
router.delete('/caves/:code/map', conDeleteCaveMap); // FR-06.04: removes map + file, cave stays
router.delete('/caves/:code/recommendation', conRemoveBeginnerRecommendation); // F-04: off the beginner list, cave stays

export default router;