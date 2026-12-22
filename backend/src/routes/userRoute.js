import express from 'express';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema } from '../validators/userValidator.js';
import { uploadAvatar } from '../middleware/upload.js';
import { conGetOwnProfile, conUpdateOwnProfile, conUploadAvatar, conDeleteAvatar, conGetAvatar } from '../controllers/userController.js';

const router = express.Router(); // authMiddleware + requireTerms run before this, in app.js

// GET
router.get('/me', conGetOwnProfile); // must stay above any /:username route, or "me" gets read as a username

router.get('/:username/avatar', conGetAvatar); // any logged-in member, even if the profile is private

// PATCH
router.patch('/me', validate(updateProfileSchema), conUpdateOwnProfile); // Joi → controller

// POST
router.post('/me/avatar', uploadAvatar, conUploadAvatar); // multer runs AFTER auth + terms (app.js), so strangers can't write a file

// DELETE
router.delete('/me/avatar', conDeleteAvatar);

export default router;