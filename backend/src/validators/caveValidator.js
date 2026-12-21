import Joi from 'joi';

// Allowed values match the CHECK constraints in schema.sql
const EXPLORATION_STATUS = ['FINISHED', 'IN_EXPLORATION', 'FOUND_NOT_EXPLORED', 'UNKNOWN'];
const PERSPECT = ['UNKNOWN', 'NONE', 'LIMITED', 'BIG', 'GOOD'];
const LAND_STATUS = ['OPEN', 'RESTRICTED', 'PERMIT_REQUIRED', 'CLOSED', 'UNKNOWN'];
const DIFFICULTY = ['BEGINNER', 'INTERMEDIATE', 'HARD'];

// All 77 provinces (official English names). Existing KML data matches these exactly (checked Day 21)
// Same list is copied in frontend/js/provinces.js for the dropdown: change both if it ever changes
export const THAI_PROVINCES = [
    'Amnat Charoen', 'Ang Thong', 'Bangkok', 'Bueng Kan', 'Buriram', 'Chachoengsao', 'Chai Nat',
    'Chaiyaphum', 'Chanthaburi', 'Chiang Mai', 'Chiang Rai', 'Chonburi', 'Chumphon', 'Kalasin',
    'Kamphaeng Phet', 'Kanchanaburi', 'Khon Kaen', 'Krabi', 'Lampang', 'Lamphun', 'Loei',
    'Lopburi', 'Mae Hong Son', 'Maha Sarakham', 'Mukdahan', 'Nakhon Nayok', 'Nakhon Pathom',
    'Nakhon Phanom', 'Nakhon Ratchasima', 'Nakhon Sawan', 'Nakhon Si Thammarat', 'Nan',
    'Narathiwat', 'Nong Bua Lamphu', 'Nong Khai', 'Nonthaburi', 'Pathum Thani', 'Pattani',
    'Phang Nga', 'Phatthalung', 'Phayao', 'Phetchabun', 'Phetchaburi', 'Phichit', 'Phitsanulok',
    'Phra Nakhon Si Ayutthaya', 'Phrae', 'Phuket', 'Prachinburi', 'Prachuap Khiri Khan', 'Ranong',
    'Ratchaburi', 'Rayong', 'Roi Et', 'Sa Kaeo', 'Sakon Nakhon', 'Samut Prakan', 'Samut Sakhon',
    'Samut Songkhram', 'Saraburi', 'Satun', 'Sing Buri', 'Sisaket', 'Songkhla', 'Sukhothai',
    'Suphan Buri', 'Surat Thani', 'Surin', 'Tak', 'Trang', 'Trat', 'Ubon Ratchathani',
    'Udon Thani', 'Uthai Thani', 'Uttaradit', 'Yala', 'Yasothon'
];

// POST /api/admin/caves (FR-06.01). Admin types the code, it can't be changed later
export const createCaveSchema = Joi.object({
    cave_code: Joi.string().trim().uppercase().pattern(/^[A-Z0-9-]{1,10}$/).required()
        .messages({ 'string.pattern.base': 'cave_code must be 1-10 letters, digits or -' }),
    cave_name: Joi.string().trim().max(50).required(),
    cave_tags: Joi.array().items(Joi.string().trim().max(50)).max(20).allow(null),
    cave_exploration_status: Joi.string().valid(...EXPLORATION_STATUS).allow(null),
    cave_locality: Joi.string().trim().max(50).allow('', null),
    cave_province: Joi.string().valid(...THAI_PROVINCES).allow('', null), // only the 77 real ones, no typos (FR-02 filter stays clean)
    cave_synonym: Joi.array().items(Joi.string().trim().max(100)).max(20).allow(null),
    cave_latitude: Joi.number().min(-90).max(90).allow(null),
    cave_longitude: Joi.number().min(-180).max(180).allow(null),
    cave_depth: Joi.number().min(0).max(9999.99).allow(null),    // DECIMAL(6,2)
    cave_length: Joi.number().min(0).max(99999.99).allow(null),  // DECIMAL(7,2)
    cave_perspect: Joi.string().valid(...PERSPECT).allow(null),
    cave_airflow: Joi.string().trim().max(255).allow('', null),
    cave_history: Joi.string().trim().max(5000).allow('', null),
    cave_position: Joi.string().trim().max(5000).allow('', null),
    cave_description: Joi.string().trim().max(5000).allow('', null),
    cave_accessibility: Joi.string().trim().max(255).allow('', null),
    cave_geo_hydro: Joi.string().trim().max(5000).allow('', null),
    cave_land_status: Joi.string().valid(...LAND_STATUS).default('UNKNOWN'),
    cave_land_status_note: Joi.string().trim().max(2000).allow('', null),
    cave_difficulty: Joi.string().valid(...DIFFICULTY).allow(null),
    cave_risk: Joi.string().trim().max(2000).allow('', null),
    cave_condition: Joi.string().trim().max(2000).allow('', null),
    cave_required_skills: Joi.array().items(Joi.string().trim().max(50)).max(20).allow(null)
});

// PATCH /api/admin/caves/:code (FR-06.02). Partial update: send only the fields you change
export const updateCaveSchema = createCaveSchema.keys({
    cave_code: Joi.forbidden(),                                // code is in the URL and never changes
    cave_name: Joi.string().trim().max(50),                    // no longer required
    cave_land_status: Joi.string().valid(...LAND_STATUS)       // NO default here, or every edit would reset it to UNKNOWN
}).min(1).messages({ 'object.min': 'Send at least one field to update' });