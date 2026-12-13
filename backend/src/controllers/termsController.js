import { fetchTermsStatus, acceptCurrentTerms } from '../services/termsService.js';

// GET
export async function conGetTerms(req, res, next) {
    try {
        const { terms, accepted } = await fetchTermsStatus(req.user.user_id);

        res.status(200).json({
            success: true,
            data: { terms, accepted }
        });
    } catch(err) {
        next(err)
    }
}

// POST
export async function conAcceptTerms(req, res, next) {
    try {
        const { termsVersion } = await acceptCurrentTerms(req.user.user_id);

        console.log(`User ${req.user.user_username} accepted terms v${termsVersion}`);
        res.status(200).json({
            success: true,
            message: `Terms v${termsVersion} accepted`
        });
    } catch(err) {
        next(err)
    }
}