import jwt from 'jsonwebtoken';
import { getUserById } from '../models/userModel.js';
import { fetchTermsStatus } from '../services/termsService.js';

// Its just for checking if you have token or not, for protecting CRUD
// Checks token is real AND account is still ACTIVE on every request (FR-05.02, FR-05.04, NFR-01)
export async function authMiddleware(req, res, next) {
    const token = req.cookies.jwt;
    if (!token) {
        const err = new Error("No token, unauthorized");
        err.status = 401;
        return next(err); // return so it stops here.
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET); // fake, tampered or expired token throws here
    } catch (err) {
        err.status = 401;
        return next(err);
    }

    try {
        // Look up user fresh from DB, so suspending/revoking works instantly, not after token expires
        const user = await getUserById(decoded.id);
        if (!user) {
            const err = new Error("User not found");
            err.status = 401;
            return next(err);
        }
        if (user.user_status !== 'ACTIVE') {
            const err = new Error(`Account is ${user.user_status.toLowerCase()}`);
            err.status = 403;
            return next(err);
        }

        req.user = user; // { user_id, user_username, user_role, ... } for later controllers to use
        next();
    } catch (err) {
        next(err); // DB error stays 500, not 401
    }
}

// Use AFTER authMiddleware. Example: router.post('/', authMiddleware, requireRole('ADMIN'), conCreateCave)
export function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.user_role)) {
            const err = new Error("Forbidden, insufficient role");
            err.status = 403;
            return next(err);
        }
        next();
    };
}

// Use AFTER authMiddleware. Blocks access until user accepted CURRENT terms version (FR-05.14)
export async function requireTerms(req, res, next) {
    try {
        const { accepted } = await fetchTermsStatus(req.user.user_id);
        if (!accepted) {
            const err = new Error("Terms not accepted");
            err.status = 403;
            return next(err);
        }
        next();
    } catch (err) {
        next(err);
    }
}