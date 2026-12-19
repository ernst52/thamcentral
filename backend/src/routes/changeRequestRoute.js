import express from 'express';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { changeRequestSchema } from '../validators/changeRequestValidator.js';
import { conSubmitChangeRequest } from '../controllers/changeRequestController.js';

const router = express.Router(); // authMiddleware + requireTerms run before this, in index.js

// POST
router.post('/', requireRole('CONTRIBUTOR'), validate(changeRequestSchema), conSubmitChangeRequest); // FR-06.05, .07: role check → Joi → controller

export default router;