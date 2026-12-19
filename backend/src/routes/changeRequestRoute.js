import express from 'express';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { changeRequestSchema } from '../validators/changeRequestValidator.js';
import { uploadCaveImage } from '../middleware/upload.js';
import { conSubmitChangeRequest, conUploadRequestImage, checkRequestId, conGetRequestImage } from '../controllers/changeRequestController.js';

const router = express.Router(); // authMiddleware + requireTerms run before this, in index.js

// GET
router.get('/images/:id', conGetRequestImage); // FR-06.06: no requireRole, the service allows the submitter + admins only

// POST
router.post('/', requireRole('CONTRIBUTOR'), validate(changeRequestSchema), conSubmitChangeRequest); // FR-06.05, .07: role check → Joi → controller

router.post('/:id/images', requireRole('CONTRIBUTOR'), checkRequestId, uploadCaveImage, conUploadRequestImage); // FR-06.06: role → id check → multer → controller, so strangers can't write a file

export default router;