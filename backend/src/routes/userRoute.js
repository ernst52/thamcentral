import express from 'express';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema, createVisitSchema } from '../validators/userValidator.js';
import { uploadAvatar } from '../middleware/upload.js';
import { conGetOwnProfile, conUpdateOwnProfile, conUploadAvatar, conDeleteAvatar, conGetAvatar, conCreateVisit, conGetOwnVisits, conDeleteOwnVisit } from '../controllers/userController.js';
const router = express.Router(); // authMiddleware + requireTerms run before this, in app.js

// GET
router.get('/me', conGetOwnProfile); // must stay above any /:username route, or "me" gets read as a username

router.get('/me/visits', conGetOwnVisits); // own visit log, private to the owner. Above /:username routes, same reason as /me

router.get('/:username/avatar', conGetAvatar); // any logged-in member, even if the profile is private

// PATCH
router.patch('/me', validate(updateProfileSchema), conUpdateOwnProfile); // Joi → controller

// POST
router.post('/me/avatar', uploadAvatar, conUploadAvatar); // multer runs AFTER auth + terms (app.js), so strangers can't write a file

router.post('/me/visits', validate(createVisitSchema), conCreateVisit); // log a visit (FR-08.01), any role

// DELETE
router.delete('/me/avatar', conDeleteAvatar);

router.delete('/me/visits/:id', conDeleteOwnVisit); // own visits only (FR-08.03), someone else's answers 404

export default router;