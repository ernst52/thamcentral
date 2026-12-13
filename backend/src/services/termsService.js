import { getCurrentTerms, hasAcceptedTerms, acceptTerms } from '../models/termsModel.js';

// Returns current terms + whether this user accepted them
export async function fetchTermsStatus(userId) {
    const terms = await getCurrentTerms();
    if (!terms) return { terms: null, accepted: true }; // no terms published = nothing to accept

    const accepted = await hasAcceptedTerms(userId, terms.terms_id);
    return { terms, accepted };
}

export async function acceptCurrentTerms(userId) {
    const terms = await getCurrentTerms();
    if (!terms) {
        const err = new Error('No terms to accept');
        err.status = 404;
        throw err;
    }

    await acceptTerms(userId, terms.terms_id);
    return { termsVersion: terms.terms_version };
}