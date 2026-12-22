import Joi from 'joi';

const CONTACT_TYPES = ['PHONE', 'LINE', 'FACEBOOK', 'INSTAGRAM', 'EMAIL', 'OTHER'];

// PATCH /api/users/me. Partial update: send only the fields you change
// user_contacts is replaced as a whole: send the full new list, [] removes them all
export const updateProfileSchema = Joi.object({
    user_display_name: Joi.string().trim().max(100), // VARCHAR(100), can be changed but not emptied
    user_bio: Joi.string().trim().max(500).allow('', null),
    user_is_public: Joi.boolean(),
    user_contacts: Joi.array().items(Joi.object({
        type: Joi.string().valid(...CONTACT_TYPES).required(),
        value: Joi.string().trim().max(200).required() // plain text, any format: phone numbers and IDs vary too much to check
    })).max(10) // two of the same type is fine, e.g. two phone numbers
}).min(1).messages({ 'object.min': 'Send at least one field to update' });