import { submitChangeRequest } from '../services/changeRequestService.js';

// POST CHANGE REQUEST (FR-06.05, .07). req.body is already cleaned by validate(changeRequestSchema)
export async function conSubmitChangeRequest(req, res, next) {
    try {
        const request = await submitChangeRequest(req.body, req.user.user_id); // submitter comes from the login, never from the body

        console.log(`Contributor ${req.user.user_username} submitted ${request.request_type} request ${request.request_id}`);
        res.status(201).json({
            success: true,
            data: request // request_status is always PENDING here
        });
    } catch(err) {
        next(err)
    }
}