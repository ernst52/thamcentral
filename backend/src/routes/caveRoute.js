import express from 'express';
import { conGetCaveByParam, conGetCaveByCode, conGetMapCave, conGetCaveImage, conGetProvinces } from '../controllers/caveController.js';

const router = express.Router(); // Using router

// GET
// router.get('/', getCaves); Removed since get by param can also work the same
router.get('/', conGetCaveByParam);

router.get('/map', conGetMapCave); // /:map will conflict with /:code route. make it /map before /:code. As /: is dynamic can be anything /nigger /chai

router.get('/provinces', conGetProvinces); // must be above /:code, or "provinces" gets read as a cave code

router.get('/images/:id', conGetCaveImage); // private image, only through here (NFR-07, CON-06)

router.get('/:code', conGetCaveByCode);

export default router;