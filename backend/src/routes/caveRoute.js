import express from 'express';
import { conGetCaveByParam, conGetCaveByCode, conGetMapCave, conGetCaveImage, conGetProvinces, conGetCaveMap, conGetCaveChangelog, conGetHomepage, conGetCaveSuggestions } from '../controllers/caveController.js';
import { requireRole } from '../middleware/auth.js';

const router = express.Router(); // Using router

// GET
// router.get('/', getCaves); Removed since get by param can also work the same
router.get('/', conGetCaveByParam);

router.get('/map', conGetMapCave); // /:map will conflict with /:code route. make it /map before /:code. As /: is dynamic can be anything /jim /chai

router.get('/provinces', conGetProvinces); // must be above /:code, or "provinces" gets read as a cave code

router.get('/home', conGetHomepage); // homepage lists (F-04). Above /:code, or "home" gets read as a cave code

router.get('/suggest', conGetCaveSuggestions); // search box dropdown, ?q=. Above /:code, or "suggest" gets read as a cave code

router.get('/images/:id', conGetCaveImage); // private image, only through here (NFR-07, CON-06)

router.get('/:code', conGetCaveByCode);

router.get('/:code/map', conGetCaveMap); // private survey map (FR-06.04, NFR-07). Not /map/:code: /map is the map-pins route above

router.get('/:code/changelog', requireRole('CONTRIBUTOR', 'ADMIN'), conGetCaveChangelog); // FR-06.08: members can't see who changed what

export default router;