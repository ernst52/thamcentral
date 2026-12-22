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

// Joi has no "date without a time" type, and Joi.date() would shift the day between timezones, so the date stays a string
function checkVisitDate(value, helpers) {
    const parsed = new Date(value);
    // Convert to a date and back: 2026-02-31 or 22/12/2026 don't come back the same, so they're refused
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        return helpers.message('visit_date must be a real date like 2026-12-31');
    }

    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }); // en-CA = YYYY-MM-DD. Thai date, whatever timezone the server is in
    if (value > today) return helpers.message('visit_date cannot be in the future'); // same format, so comparing text works
    if (value < '1900-01-01') return helpers.message('visit_date is too old');

    return value;
}

// POST /api/users/me/visits (FR-08.01). The user comes from the login cookie, never from the body
export const createVisitSchema = Joi.object({
    cave_code: Joi.string().trim().uppercase().max(10).required(),
    visit_date: Joi.string().trim().required().custom(checkVisitDate),
    visit_note: Joi.string().trim().max(500).allow('', null) // optional
});