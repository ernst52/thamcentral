import Joi from 'joi';
import { createCaveSchema, updateCaveSchema } from './caveValidator.js';

// Same rules as the admin forms, minus the fields only an admin may set
const addDataSchema = createCaveSchema.keys({
    cave_code: Joi.forbidden(),       // admin assigns the code at approval
    cave_difficulty: Joi.forbidden()  // admin only (BRL-09)
});

const editDataSchema = updateCaveSchema.keys({ // cave_code is already forbidden there
    cave_difficulty: Joi.forbidden()
}).min(0); // {} is allowed: photo-only request, images are uploaded after (FR-06.06)

// POST /api/requests (FR-06.05, .07). What's required depends on request_type
export const changeRequestSchema = Joi.object({
    request_type: Joi.string().valid('ADD', 'EDIT', 'DELETE').required(),

    // Which cave to edit/delete. A new cave has no code yet
    cave_code: Joi.when('request_type', {
        is: 'ADD',
        then: Joi.forbidden(),
        otherwise: Joi.string().trim().max(10).required()
    }),

    // The proposed cave fields. DELETE has none
    request_data: Joi.when('request_type', {
        switch: [
            { is: 'ADD', then: addDataSchema.required() },
            { is: 'EDIT', then: editDataSchema.required(), otherwise: Joi.forbidden() }
        ]
    }),

    // DELETE must say why, optional for the others
    request_reason: Joi.when('request_type', {
        is: 'DELETE',
        then: Joi.string().trim().max(2000).required(),
        otherwise: Joi.string().trim().max(2000).allow('', null)
    })
});

// PATCH /api/admin/requests/:id/reject (FR-06.11). The contributor must be told why
export const rejectRequestSchema = Joi.object({
    request_review_note: Joi.string().trim().max(2000).required()
});

// PATCH /api/admin/requests/:id/approve (FR-06.10). Admin picks the code when approving a new cave
// Optional here because only ADD needs it, and the type is in the DB, not in this body. The service checks that part
export const approveRequestSchema = Joi.object({
    cave_code: createCaveSchema.extract('cave_code').optional() // same rule as the admin form: 1-10 letters, digits or -
});