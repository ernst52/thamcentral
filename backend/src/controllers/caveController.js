import { fetchCaveByParam, fetchCaveDetail, fetchMapCave, fetchCaveImage, fetchProvinces, fetchCaveMapFile, fetchCaveChangelog, fetchHomepage, fetchCaveSuggestions } from "../services/caveService.js";

// GET
// For testing
/*export async function getCaves(req, res, next) {
    try {
        const caves = await fetchAllCaves();

        console.log("Caves loaded");
        res.status(200).json({
            success: true,
            data: caves
        });
    } catch(err) {
        next(err)
    }
}

*/

export async function conGetCaveByParam(req, res, next) {
    try {
        const { code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage } = req.query; // differ from req.params req.params is for URL segments like /api/caves/:i req.query is for ?name=nigga&province=agartha
        const { caves, totalCaves, limit, page } = await fetchCaveByParam(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage);
        // limit + page come clamped from the model, no need to parseInt again here
        
        console.log("Cave laoded");
        res.status(200).json({
            success: true,
            data: caves,
            page: page, // the real page used, not whatever the user typed
            totalCaves: totalCaves,
            totalPages: Math.ceil(totalCaves / limit)
        });
    } catch(err) {
        next(err)
    }
}

export async function conGetCaveByCode(req, res, next) {
    try {
        const { code } = req.params;
        const cave = await fetchCaveDetail(code, req.user.user_id); // cave + images + nearby (FR-03.05-06) + is_favorite for this user

        console.log(`Cave ${code} loaded`)
        res.status(200).json({
            success: true,
            data: cave
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/cave/:code/changelog: who changed what and when (FR-06.08). CONTRIBUTOR + ADMIN only, checked in the route
export async function conGetCaveChangelog(req, res, next) {
    try {
        const changelog = await fetchCaveChangelog(req.params.code);

        res.status(200).json({
            success: true,
            data: changelog // [] if the cave has no history yet
        });
    } catch(err) {
        next(err)
    }
}

export async function conGetMapCave (req, res, next) {
    try {
        const { code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search } = req.query; // differ from req.params req.params is for URL segments like /api/caves/:i req.query is for ?name=...&province=...
        const cave = await fetchMapCave(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search);
        
        console.log("Caves laoded");
        res.status(200).json({
            success: true,
            data: cave
        });
    } catch(err) {
        next(err)
    }
}

export async function conGetProvinces(req, res, next) {
    try {
        const provinces = await fetchProvinces();

        res.status(200).json({
            success: true,
            data: provinces
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/cave/suggest?q=dun: up to 8 caves for the search box dropdown. Short or missing q gives []
export async function conGetCaveSuggestions(req, res, next) {
    try {
        const suggestions = await fetchCaveSuggestions(req.query.q);

        res.status(200).json({
            success: true,
            data: suggestions
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/cave/home: homepage lists (F-04). Any logged-in member who accepted the terms, checked before the router
export async function conGetHomepage(req, res, next) {
    try {
        const homepage = await fetchHomepage();

        res.status(200).json({
            success: true,
            data: homepage // { beginner, longest, deepest, recent }
        });
    } catch(err) {
        next(err)
    }
}

export async function conGetCaveImage(req, res, next) {
    try {
        const id = parseInt(req.params.id);
        if (!id) {
            const err = new Error('Invalid image id');
            err.status = 400;
            return next(err);
        }

        const { filePath, mime } = await fetchCaveImage(id);

        res.sendFile(filePath, {
            headers: {
                'Content-Type': mime, // the type WE stored, not guessed from the file
                'Cache-Control': 'private, no-store' // no shared or browser cache: logged-out / revoked users can't pull it back (BRL-01)
            }
        }, (err) => {
            if (err) { // row exists but file is gone from disk
                if (!res.headersSent) {
                    const notFound = new Error('Image not found');
                    notFound.status = 404;
                    return next(notFound);
                }
            }
        });
    } catch(err) {
        next(err)
    }
}

// GET /api/cave/:code/map: private survey map, only through here (FR-06.04, NFR-07)
export async function conGetCaveMap(req, res, next) {
    try {
        const { filePath, mime } = await fetchCaveMapFile(req.params.code);

        res.sendFile(filePath, {
            headers: {
                'Content-Type': mime, // the type WE stored, not guessed from the file
                'Cache-Control': 'private, no-store' // same rule as images (BRL-01)
            }
        }, (err) => {
            if (err) { // row says there's a map but the file is gone from disk
                if (!res.headersSent) {
                    const notFound = new Error('Map not found');
                    notFound.status = 404;
                    return next(notFound);
                }
            }
        });
    } catch(err) {
        next(err)
    }
}