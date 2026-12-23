import express from 'express'; // These niggas are important! For easy routing!
import helmet from 'helmet'; // For securing thing automatically setting a bunch of HTTP security headers 
import morgan from 'morgan'; // for logging HTTP requests
import cookieParser from 'cookie-parser'; // Cookie stuff
import cors from 'cors'; // For connecting frontend and backend

// CONFIGS
import caveRouter from './src/routes/caveRoute.js'
import authRouter from './src/routes/authRoute.js'
import adminRouter from './src/routes/adminRoute.js'
import termsRouter from './src/routes/termsRoute.js'
import changeRequestRouter from './src/routes/changeRequestRoute.js'
import userRouter from './src/routes/userRoute.js'
import tripRouter from './src/routes/tripRoute.js'
import { errorHandler } from './src/middleware/errorHandler.js';
import { authMiddleware, requireTerms } from './src/middleware/auth.js';

const app = express(); // Using express
app.use(helmet({
    contentSecurityPolicy: { // To bypass security bullshit
        directives: {
            scriptSrc: ["'self'", "https://unpkg.com"],
            styleSrc: ["'self'", "https://unpkg.com", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "https://*.tile.openstreetmap.org", "https://*.tile.opentopomap.org", "https://server.arcgisonline.com", "https://unpkg.com"],
        }
    },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" }
})); // It just quietly sets secure HTTP headers on every response.
app.use((req, res, next) => { // Tells search engines not to list anything from this site. Above express.static, so pages, files and API all get it
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
});
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev')); // For logging every request with method, path, status code and response time. Off during tests so output stays readable
app.use(express.json()); // For turning fetched json into readable chunks used to be const bodyParser = require('body-parser'); but that's ancient
app.use(cookieParser()); // Make cookies readable
app.use(express.static('../frontend')); // FOR NOW, also btw this one let you see the frontend stuff
app.use(cors({
    origin: 'http://localhost:5000',
    credentials: true
})); // This config applies to all routes

// MAIN

// Cave
app.use('/api/cave', authMiddleware, requireTerms, caveRouter);

// Auth
app.use('/api/auth', authRouter);

// Admin
app.use('/api/admin', adminRouter);

// Terms
app.use('/api/terms', termsRouter);

// Change requests (contributor proposals)
app.use('/api/requests', authMiddleware, requireTerms, changeRequestRouter);

// Users (profiles). Login needed for everything here: "public" profile means other members, not the internet
app.use('/api/users', authMiddleware, requireTerms, userRouter);

// Trips. Only makes a PDF, trip details are never saved
app.use('/api/trips', authMiddleware, requireTerms, tripRouter);

// Error handler
app.use(errorHandler)

export default app; // index.js starts it, tests import it