import fs from 'fs/promises';
import path from 'path';
import { getCaveByParam, getCaveByCode, getMapCave, getNearbyCaves, getProvinces, createCaveLogged, updateCaveLogged, softDeleteCaveLogged, setCaveMap, getCaveMap, clearCaveMap, getTopCaves, getBeginnerCaves, getRecentlyAddedCaves, setCaveThumbnail, getCaveSuggestions, setBeginnerRecommended, getAdminCaves, restoreCaveLogged } from "../models/caveModel.js";
import { createCaveImage, getCaveImageById, deleteCaveImage, getCaveImagesByCaveId } from '../models/caveImageModel.js';
import { CAVE_IMAGE_DIR, CAVE_MAP_DIR } from '../middleware/upload.js';
import { getChangelogByCaveId } from '../models/changelogModel.js';
import { getVisitTotalsByCaveId } from '../models/visitModel.js';
import { isFavorite } from '../models/favoriteModel.js';

// GET 
/* For testing
export async function fetchAllCaves() {
    return await getAllCaves();
}
*/

// Clients never see the map's filename on disk (NFR-07), only whether a map exists
function toPublicCave(cave) {
    const { cave_map_filename, ...rest } = cave;
    return { ...rest, has_map: cave_map_filename !== null };
}

export async function fetchCaveByParam(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage){
    const { caves, totalCaves, limit, page } = await getCaveByParam(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage);
    return { caves: caves.map(toPublicCave), totalCaves, limit, page };
}

export async function fetchCaveByCode(code) {
    const cave = await getCaveByCode(code);
    if (!cave) { // wrong code OR soft deleted, same answer either way
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }
    return cave;
}

// FR-03.06: nearby caves within 10 km, at most 10, nearest first
const NEARBY_RADIUS_KM = 10;
const NEARBY_LIMIT = 10;

// Cave detail page: the cave + its image ids + nearby caves (FR-03.05-06) + visit totals (FR-08.05)
// + is_favorite for the user who is asking (FR-08.02), never how many others favorited it
export async function fetchCaveDetail(code, userId) {
    const cave = await fetchCaveByCode(code); // 404 if wrong code or soft deleted

    // A cave with no coordinates can't have "nearby", so skip the query instead of failing
    const hasCoords = cave.cave_latitude !== null && cave.cave_longitude !== null;

    const [images, nearby, visits, is_favorite] = await Promise.all([
        getCaveImagesByCaveId(cave.cave_id),
        hasCoords
            ? getNearbyCaves(cave.cave_id, cave.cave_latitude, cave.cave_longitude, NEARBY_RADIUS_KM, NEARBY_LIMIT)
            : [],
        getVisitTotalsByCaveId(cave.cave_id),
        isFavorite(userId, cave.cave_id)
    ]);

    // Same rule as the map: admin's pick, else oldest photo (images are sorted by image_id ASC), else null → frontend default
    const thumbnail_image_id = cave.cave_thumbnail_image_id ?? images[0]?.image_id ?? null;

    return { ...toPublicCave(cave), thumbnail_image_id, images, nearby, visits, is_favorite }; // visits = { total_visits, total_visitors }, never dates or names
}

// Cave history for contributors and admins (FR-06.08). The route already checked the role
export async function fetchCaveChangelog(code) {
    const cave = await fetchCaveByCode(code); // 404 if wrong code or soft deleted, same as the cave page
    return await getChangelogByCaveId(cave.cave_id);
}

export async function fetchMapCave(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search) {
    return await getMapCave(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search);
}

export async function fetchProvinces() {
    return await getProvinces();
}

// Search box suggestions. Called on every keystroke (debounced by the frontend), so keep it cheap
const SUGGEST_LIMIT = 8;
const SUGGEST_MIN_LENGTH = 2; // 1 letter matches thousands of caves, not useful
const SUGGEST_MAX_LENGTH = 50; // longest cave_name is VARCHAR(50), anything longer can't match

export async function fetchCaveSuggestions(q) {
    const text = typeof q === 'string' ? q.trim() : ''; // ?q=a&q=b gives an array, treat it as empty
    if (text.length < SUGGEST_MIN_LENGTH) return []; // empty list, not an error: the user is still typing

    // % and _ are wildcards in ILIKE. Escape them (and \ itself) so "50%" searches for "50%", not "50 anything"
    const escaped = text.slice(0, SUGGEST_MAX_LENGTH).replace(/[\\%_]/g, '\\$&');
    return await getCaveSuggestions(escaped, SUGGEST_LIMIT);
}

// Homepage lists (F-04). Beginner = picked by an admin, never automatic. Longest/deepest are automatic by measurement
const HOME_LIST_LIMIT = 10; // the automatic lists only, the beginner list shows every pick

export async function fetchHomepage() {
    // 4 independent reads, so run them at the same time instead of one after another
    const [beginner, longest, deepest, recent] = await Promise.all([
        getBeginnerCaves(),
        getTopCaves('cave_length', HOME_LIST_LIMIT),
        getTopCaves('cave_depth', HOME_LIST_LIMIT),
        getRecentlyAddedCaves(HOME_LIST_LIMIT)
    ]);

    return { beginner, longest, deepest, recent }; // every list can be [], frontend shows "nothing yet"
}

// ADMIN CAVE CRUD (FR-06.01-03). Every change also writes a changelog entry (FR-06.08), adminId = who did it

// GET: the admin table, can include soft-deleted caves
const ADMIN_LIST_STATUSES = ['LIVE', 'DELETED', 'ALL'];

export async function fetchAdminCaves(status = 'LIVE', search, pageSize, currentPage) { // no ?status= in the URL → live caves
    if (!ADMIN_LIST_STATUSES.includes(status)) {
        const err = new Error(`status must be one of: ${ADMIN_LIST_STATUSES.join(', ')}`);
        err.status = 400;
        throw err;
    }

    const text = typeof search === 'string' ? search.trim() : ''; // missing or ?search=a&search=b → no search
    const escaped = text.replace(/[\\%_]/g, '\\$&'); // same as fetchCaveSuggestions: % and _ are plain characters here, not wildcards

    // Clamped so a negative or giant number can't crash Postgres
    const limit = Math.min(Math.max(parseInt(pageSize) || 20, 1), 100);
    const page = Math.min(Math.max(parseInt(currentPage) || 1, 1), 1000000);

    const { caves, totalCaves } = await getAdminCaves(status, escaped, limit, (page - 1) * limit);
    return { caves, totalCaves, limit, page }; // limit + page are the clamped ones
}

// POST
export async function addCave(caveData, adminId) {
    try {
        return toPublicCave(await createCaveLogged(caveData, adminId));
    } catch (err) {
        if (err.code === '23505') { // Postgres unique_violation on cave_code
            const conflict = new Error(`Cave code ${caveData.cave_code} already exists`);
            conflict.status = 409;
            throw conflict;
        }
        throw err; // anything else stays a 500
    }
}

// PATCH
export async function editCave(code, fields, adminId) {
    const cave = await updateCaveLogged(code, fields, adminId);
    if (!cave) { // wrong code OR soft deleted, same answer either way
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }
    return toPublicCave(cave);
}

// DELETE (soft)
export async function removeCave(code, adminId) {
    const cave = await softDeleteCaveLogged(code, adminId);
    if (!cave) { // wrong code OR already deleted
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }
    return cave;
}

// PATCH: undo a soft delete
export async function restoreCave(code, adminId) {
    const cave = await restoreCaveLogged(code, adminId);
    if (!cave) { // wrong code OR the cave isn't deleted
        const err = new Error('No deleted cave with this code');
        err.status = 404;
        throw err;
    }
    return cave; // cave_deleted_at is null now
}

// UPLOAD IMAGES
// POST
// multer has ALREADY saved the file by the time we get here, so any failure must delete it again
export async function addCaveImage(code, file, uploadedBy) {
    if (!file) {
        const err = new Error('Image file is required (form-data field "image")');
        err.status = 400;
        throw err;
    }
    try {
        const cave = await fetchCaveByCode(code); // 404 if wrong code or soft deleted
        return await createCaveImage(cave.cave_id, file.filename, file.mimetype, file.size, uploadedBy);
    } catch (err) {
        await fs.unlink(file.path).catch(() => {}); // no orphan files on disk
        throw err;
    }
}

// GET
export async function fetchCaveImage(id) {
    const image = await getCaveImageById(id);
    if (!image) {
        const err = new Error('Image not found');
        err.status = 404;
        throw err;
    }
    return {
        filePath: path.join(CAVE_IMAGE_DIR, image.image_filename),
        mime: image.image_mime
    };
}

// DELETE
export async function removeCaveImage(id) {
    const image = await deleteCaveImage(id); // row first: once it's gone, nobody can request the image anymore
    if (!image) {
        const err = new Error('Image not found');
        err.status = 404;
        throw err;
    }

    try {
        await fs.unlink(path.join(CAVE_IMAGE_DIR, image.image_filename));
    } catch (err) {
        // file already missing, or locked: row is gone so it's unreachable anyway, just log it
        console.error(`Could not delete file ${image.image_filename}: ${err.message}`);
    }

    return { image_id: image.image_id, image_cave_id: image.image_cave_id };
}

// CAVE MAP (FR-06.04)
// POST: first upload OR replace. file = multer's req.file, or a look-alike { filename, mimetype, size, path } from the import script
export async function uploadMap(code, file, uploadedBy, sourceUrl = null) {
    if (!file) {
        const err = new Error('Map file is required (form-data field "map")');
        err.status = 400;
        throw err;
    }

    let saved;
    try {
        saved = await setCaveMap(code, file.filename, file.mimetype, file.size, sourceUrl, uploadedBy);
    } catch (err) {
        await fs.unlink(file.path).catch(() => {}); // DB failed → no orphan file
        throw err;
    }

    if (!saved) { // wrong code or soft deleted
        await fs.unlink(file.path).catch(() => {});
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }

    // Replaced an old map → its file is now unreachable, remove it from disk
    if (saved.old_filename) {
        await fs.unlink(path.join(CAVE_MAP_DIR, saved.old_filename))
            .catch(err => console.error(`Could not delete old map ${saved.old_filename}: ${err.message}`));
    }

    const { old_filename, ...map } = saved; // never send filenames to the client
    return map; // cave_code, mime, size, source_url, uploaded_at
}

// GET: where the map file is + its type, for sendFile
export async function fetchCaveMapFile(code) {
    const map = await getCaveMap(code);
    if (!map) { // no cave, soft deleted, or no map, same answer
        const err = new Error('Map not found');
        err.status = 404;
        throw err;
    }
    return {
        filePath: path.join(CAVE_MAP_DIR, map.cave_map_filename),
        mime: map.cave_map_mime
    };
}

// DELETE: hard delete of the map (cave stays). Row first, then file, same order as removeCaveImage
export async function removeMap(code) {
    const cleared = await clearCaveMap(code);
    if (!cleared) { // no cave, soft deleted, or no map
        const err = new Error('Map not found');
        err.status = 404;
        throw err;
    }

    try {
        await fs.unlink(path.join(CAVE_MAP_DIR, cleared.old_filename));
    } catch (err) {
        // file already missing or locked: row no longer points at it, so it's unreachable anyway
        console.error(`Could not delete map file ${cleared.old_filename}: ${err.message}`);
    }

    return { cave_code: cleared.cave_code }; // no filename out
}

// CAVE THUMBNAIL 
// PATCH: imageId = one of this cave's photos, or null to go back to the automatic "oldest photo"
export async function setThumbnail(code, imageId) {
    if (imageId !== null && !(Number.isInteger(imageId) && imageId > 0)) { // missing (undefined), "12", 1.5, -1 all fail
        const err = new Error('image_id must be a positive integer, or null to clear');
        err.status = 400;
        throw err;
    }

    await fetchCaveByCode(code); // 404 first, so the null below can only mean "wrong photo"

    const saved = await setCaveThumbnail(code, imageId);
    if (!saved) {
        const err = new Error('Image not found for this cave');
        err.status = 400;
        throw err;
    }
    return saved; // { cave_code, cave_thumbnail_image_id }
}

// BEGINNER RECOMMENDATIONS
// recommended: true = put the cave on the homepage list, false = take it off. The cave itself stays either way
export async function changeBeginnerRecommendation(code, recommended) {
    const cave = await setBeginnerRecommended(code, recommended);
    if (!cave) { // wrong code OR soft deleted, same answer either way
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }
    return cave; // { cave_code, cave_name, cave_beginner_recommended_at }
}