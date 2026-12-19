import { createChangeRequest } from '../models/changeRequestModel.js';
import { fetchCaveByCode } from './caveService.js';

// POST
// Contributor submits a proposal (FR-06.05, .07). request = req.body already checked by Joi
export async function submitChangeRequest(request, submittedBy) {
    const { request_type, cave_code, request_data, request_reason } = request;

    let caveId = null; // ADD: the cave doesn't exist yet
    if (request_type !== 'ADD') {
        const cave = await fetchCaveByCode(cave_code); // 404 if wrong code or soft deleted
        caveId = cave.cave_id;
    }

    return await createChangeRequest(
        request_type,
        caveId,
        request_data ?? null,   // DELETE has no data
        request_reason || null, // '' is saved as NULL
        submittedBy
    );
}