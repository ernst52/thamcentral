import express from 'express';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema, createVisitSchema } from '../validators/userValidator.js';
import { uploadAvatar } from '../middleware/upload.js';
import { conGetOwnProfile, conGetUserProfile, conUpdateOwnProfile, conUploadAvatar, conDeleteAvatar, conGetAvatar, conCreateVisit, conGetOwnVisits, conDeleteOwnVisit, conGetOwnFavorites, conAddFavorite, conRemoveFavorite } from '../controllers/userController.js';
const router = express.Router(); // authMiddleware + requireTerms run before this, in app.js

// GET
router.get('/me', conGetOwnProfile); // must stay above any /:username route, or "me" gets read as a username

router.get('/me/visits', conGetOwnVisits); // own visit log, private to the owner. Above /:username routes, same reason as /me

router.get('/me/favorites', conGetOwnFavorites); // own favorites, private to the owner. Above /:username routes, same reason as /me

router.get('/:username/avatar', conGetAvatar); // any logged-in member, even if the profile is private

router.get('/:username', conGetUserProfile); // another member's profile (FR-08.06-08). Keep it below every GET /me route, or "me" gets read as a username

// PATCH
router.patch('/me', validate(updateProfileSchema), conUpdateOwnProfile); // Joi → controller

// POST
router.post('/me/avatar', uploadAvatar, conUploadAvatar); // multer runs AFTER auth + terms (app.js), so strangers can't write a file

router.post('/me/visits', validate(createVisitSchema), conCreateVisit); // log a visit (FR-08.01), any role

router.post('/me/favorites/:code', conAddFavorite); // favorite a cave (FR-08.02), any role, no body

// DELETE
router.delete('/me/avatar', conDeleteAvatar);

router.delete('/me/visits/:id', conDeleteOwnVisit); // own visits only (FR-08.03), someone else's answers 404

router.delete('/me/favorites/:code', conRemoveFavorite); // un-favorite a cave, safe to repeat

export default router;