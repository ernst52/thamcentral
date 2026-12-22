import express from 'express';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema } from '../validators/userValidator.js';
import { conGetOwnProfile, conUpdateOwnProfile } from '../controllers/userController.js';

const router = express.Router(); // authMiddleware + requireTerms run before this, in app.js

// GET
router.get('/me', conGetOwnProfile); // must stay above any /:username route, or "me" gets read as a username

// PATCH
router.patch('/me', validate(updateProfileSchema), conUpdateOwnProfile); // Joi → controller

export default router;