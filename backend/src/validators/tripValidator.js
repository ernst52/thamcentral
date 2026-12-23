import Joi from 'joi';

const PHONE = /^[+(]?[0-9][0-9 ()-]{5,24}$/; // 081-234-5678, +66 81 234 5678. Loose on purpose, foreign numbers vary

const personSchema = Joi.object({
    name: Joi.string().trim().max(100).required(),
    phone: Joi.string().trim().pattern(PHONE).required()
        .messages({ 'string.pattern.base': '{{#label}} must be a phone number' })
});

// Same trick as checkVisitDate: convert and back, so 2026-02-31 is refused
function checkDateTime(value, helpers) {
    const parsed = new Date(`${value}Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 16) !== value) {
        return helpers.message('{{#label}} must be a real date and time like 2026-12-31T09:00');
    }
    return value;
}

// All times share the format YYYY-MM-DDTHH:mm, so comparing them as text works
function checkTimeOrder(trip, helpers) {
    const { entry_at, exit_at, callout_at } = trip;
    if (exit_at <= entry_at) return helpers.message('exit_at must be after entry_at');
    if (callout_at < exit_at) return helpers.message('callout_at cannot be before exit_at');

    const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 16).replace(' ', 'T'); // sv-SE = YYYY-MM-DD HH:mm:ss
    if (callout_at <= now) return helpers.message('callout_at must be in the future'); // catches a wrong day or year

    return trip;
}

// POST /api/trips/pdf (FR-07.02). Nothing here is ever saved (FR-07.13)
// Cave: send cave_code for a cave in the system, OR cave_name + cave_location for one that isn't (FR-07.12)
export const createTripPdfSchema = Joi.object({
    leader: personSchema.required(),
    members: Joi.array().items(Joi.string().trim().max(100)).max(30).default([]), // names only, without the leader
    cave_code: Joi.string().trim().uppercase().max(10),
    cave_name: Joi.string().trim().max(100),
    cave_location: Joi.string().trim().max(300), // free text: coordinates or a description
    entry_at: Joi.string().trim().required().custom(checkDateTime),
    exit_at: Joi.string().trim().required().custom(checkDateTime), // estimated
    callout_at: Joi.string().trim().required().custom(checkDateTime),
    meeting_point: Joi.string().trim().max(500).required(), // or the route
    emergency_contact: personSchema.required()
})
    .xor('cave_code', 'cave_name') // exactly one of the two
    .with('cave_name', 'cave_location')
    .without('cave_code', 'cave_location')
    .custom(checkTimeOrder)
    .messages({
        'object.missing': 'Send cave_code, or cave_name with cave_location',
        'object.xor': 'Send either cave_code or cave_name, not both',
        'object.with': 'cave_location is required when you type the cave name yourself',
        'object.without': 'cave_location is only for caves that are not in the system'
    });