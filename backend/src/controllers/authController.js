import { login, activate, resetPassword } from '../services/authService.js';
import { fetchTermsStatus } from '../services/termsService.js';

const isProd = process.env.NODE_ENV === 'production';

export async function conLogin(req, res, next) {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            const err = new Error('Username and password are required');
            err.status = 400;
            return next(err);
        }

        const { token, user } = await login(username, password);

        res.cookie('jwt', token, {  // name must be 'jwt', auth.js reads req.cookies.jwt
            httpOnly: true,         // JS in the browser can't read it (stops XSS token theft)
            secure: isProd,         // HTTPS only in production
            sameSite: isProd ? 'none' : 'lax', // 'none' needed later: Vercel frontend + home server backend are different sites
            maxAge: 8 * 60 * 60 * 1000 // 8h, same as JWT_EXPIRES_IN
        });

        console.log(`User ${user.user_username} logged in`);
        res.status(200).json({
            success: true,
            data: user // no token in body, it's in the cookie
        });
    } catch(err) {
        next(err)
    }
}

export async function conLogout(req, res, next) {
    try {
        res.clearCookie('jwt', {  // options must match the ones used in res.cookie, or browser won't clear it
            httpOnly: true,
            secure: isProd,
            sameSite: isProd ? 'none' : 'lax'
        });

        res.status(200).json({
            success: true,
            message: 'Logged out'
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/auth/me: who is logged in, so pages can show role-based parts (FR-05.16)
// authMiddleware already loaded the user from the DB (only safe columns, no password hash)
// No requireTerms on this route, so it also tells the frontend if the terms modal must show (FR-05.14)
export async function conMe(req, res, next) {
    try {
        const { user_id, user_username, user_display_name, user_role } = req.user;
        const { accepted } = await fetchTermsStatus(user_id); // same check requireTerms uses

        res.status(200).json({
            success: true,
            data: { user_id, user_username, user_display_name, user_role, terms_accepted: accepted }
        });
    } catch(err) {
        next(err)
    }
}

export async function conActivate(req, res, next) {
    try {
        const { username, code, password } = req.body;
        if (!username || !code || !password) {
            const err = new Error('Username, invite code and password are required');
            err.status = 400;
            return next(err);
        }

        const user = await activate(username, code, password);

        console.log(`User ${user.user_username} activated`);
        res.status(200).json({
            success: true,
            data: user
        });
    } catch(err) {
        next(err)
    }
}

export async function conResetPassword(req, res, next) {
    try {
        const { username, code, password } = req.body;
        if (!username || !code || !password) {
            const err = new Error('Username, reset code and password are required');
            err.status = 400;
            return next(err);
        }

        const user = await resetPassword(username, code, password);

        console.log(`User ${user.user_username} reset their password`);
        res.status(200).json({
            success: true,
            data: user
        });
    } catch(err) {
        next(err)
    }
}

