import fs from 'fs/promises';
import path from 'path';
import { getCaveByParam, getCaveByCode, getMapCave, getNearbyCaves, getProvinces, createCave, updateCave, softDeleteCave } from "../models/caveModel.js";
import { createCaveImage, getCaveImageById, deleteCaveImage, getCaveImagesByCaveId } from '../models/caveImageModel.js';
import { CAVE_IMAGE_DIR } from '../middleware/upload.js';


// GET 
/* For testing
export async function fetchAllCaves() {
    return await getAllCaves();
}
*/

export async function fetchCaveByParam(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage){
    return await getCaveByParam(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, pageSize, currentPage);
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

// Cave detail page: the cave + its image ids + nearby caves (FR-03.05-06)
export async function fetchCaveDetail(code) {
    const cave = await fetchCaveByCode(code); // 404 if wrong code or soft deleted

    // A cave with no coordinates can't have "nearby", so skip the query instead of failing
    const hasCoords = cave.cave_latitude !== null && cave.cave_longitude !== null;

    const [images, nearby] = await Promise.all([
        getCaveImagesByCaveId(cave.cave_id),
        hasCoords
            ? getNearbyCaves(cave.cave_id, cave.cave_latitude, cave.cave_longitude, NEARBY_RADIUS_KM, NEARBY_LIMIT)
            : []
    ]);

    return { ...cave, images, nearby };
}

export async function fetchMapCave(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search) {
    return await getMapCave(code, name, province, length_min, length_max, depth_min, depth_max, sort, order, search);
}

export async function fetchProvinces() {
    return await getProvinces();
}

// ADMIN CAVE CRUD (FR-06.01-03)
// POST
export async function addCave(caveData) {
    try {
        return await createCave(caveData);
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
export async function editCave(code, fields) {
    const cave = await updateCave(code, fields);
    if (!cave) { // wrong code OR soft deleted, same answer either way
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }
    return cave;
}

// DELETE (soft)
export async function removeCave(code) {
    const cave = await softDeleteCave(code);
    if (!cave) { // wrong code OR already deleted
        const err = new Error('Cave not found');
        err.status = 404;
        throw err;
    }
    return cave;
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