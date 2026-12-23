const WINDOW_MS = 60 * 1000; // tries are counted per minute
const BLOCK_MS = 15 * 60 * 1000; // too many tries = blocked this long

// Counts tries per key, in memory only: restarting the server clears it
function createCounter(max) {
    const entries = new Map(); // key -> { count, blocked, endsAt }

    setInterval(() => { // drop finished entries, so the Map can't grow forever
        const now = Date.now();
        for (const [key, entry] of entries) if (entry.endsAt <= now) entries.delete(key);
    }, WINDOW_MS).unref(); // unref: this timer alone doesn't keep Node running

    return {
        // Counts one try. Returns how many ms the key is still blocked, 0 = allowed
        hit(key) {
            const now = Date.now();
            let entry = entries.get(key);
            if (!entry || entry.endsAt <= now) {
                entry = { count: 0, blocked: false, endsAt: now + WINDOW_MS };
                entries.set(key, entry);
            }
            if (entry.blocked) return entry.endsAt - now; // trying again doesn't make the block longer

            entry.count++;
            if (entry.count <= max) return 0;
            entry.blocked = true;
            entry.endsAt = now + BLOCK_MS;
            return BLOCK_MS;
        },
        undo(key) {
            const entry = entries.get(key);
            if (entry && !entry.blocked && entry.count > 0) entry.count--;
        }
    };
}

// NFR-07: stops password and code guessing. Usage: router.post('/login', limitTries(), conLogin)
// maxPerUser = same IP + same username, so members on one Wi-Fi don't block each other
// maxPerIp = one IP trying many usernames
export function limitTries({ maxPerUser = 5, maxPerIp = 30 } = {}) {
    const users = createCounter(maxPerUser);
    const ips = createCounter(maxPerIp);

    return (req, res, next) => {
        const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 100) : '';
        const userKey = `${req.ip} ${username}`;

        const blockedFor = ips.hit(req.ip) || users.hit(userKey); // counted before the password check, so many requests at once don't slip through
        if (blockedFor) {
            const seconds = Math.ceil(blockedFor / 1000);
            res.set('Retry-After', String(seconds));
            const err = new Error(`Too many attempts. Try again in ${Math.ceil(seconds / 60)} minutes`);
            err.status = 429;
            return next(err);
        }

        res.on('finish', () => { // a successful try doesn't count
            if (res.statusCode < 400) {
                ips.undo(req.ip);
                users.undo(userKey);
            }
        });
        next();
    };
}