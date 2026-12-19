// node scripts/importSurveyMaps.js   (run from backend/)
// Reads content/surveys/manifest.json (made by downloadSurveys.js) and picks ONE map per cave (FR-06.04)
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import pool from '../src/config/db.js';
import { uploadMap } from '../src/services/caveService.js';
import { CAVE_MAP_DIR } from '../src/middleware/upload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SURVEY_DIR = path.join(__dirname, '../content/surveys');
const MANIFEST_PATH = path.join(SURVEY_DIR, 'manifest.json');

// 'cm0097-hub-pha-khao-cm245-angkhang.png' → ['CM0097', 'CM0245']
function codesFromName(relPath) {
    const matches = path.basename(relPath).matchAll(/(?<![a-z0-9])([a-z]{2,3})(\d{3,4})(?![a-z0-9])/gi);
    return [...new Set([...matches].map(m => m[1].toUpperCase() + m[2].padStart(4, '0')))];
}

// Decides which file each cave gets. Anything unclear goes on a list for a human instead of being guessed
function buildPlan(manifest) {
    const candidates = new Map(); // code → [{ file, score }]
    const noCode = [];
    const mismatch = [];

    for (const file of manifest) {
        const nameCodes = codesFromName(file.relPath);
        const codes = [...new Set([...file.codes, ...nameCodes])]; // table codes + filename codes

        if (codes.length === 0) {
            noCode.push(file);
            continue;
        }
        // Both have codes but share none: one of them is wrong, don't guess
        if (file.codes.length > 0 && nameCodes.length > 0 && !nameCodes.some(c => file.codes.includes(c))) {
            mismatch.push(file);
            continue;
        }

        for (const code of codes) {
            // Lowest score wins: plan before section/elevation, table code before filename-only code
            const score = (/section|elevation/i.test(file.relPath) ? 4 : 0)
                + (file.codes.includes(code) ? 0 : 2)
                + (nameCodes.includes(code) ? 0 : 1);
            if (!candidates.has(code)) candidates.set(code, []);
            candidates.get(code).push({ file, score });
        }
    }

    const chosen = new Map(); // code → file
    const extras = [];        // left out because the cave already has a better map
    for (const [code, list] of candidates) {
        list.sort((a, b) => a.score - b.score);
        chosen.set(code, list[0].file);
        for (const { file } of list.slice(1)) extras.push({ code, file });
    }
    return { chosen, extras, noCode, mismatch };
}

const MIME_BY_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf' };

// Copies one survey into uploads/maps under a random name, then saves it with the same service the admin upload uses
// Each cave gets its OWN copy, so deleting one cave's map never breaks another's
async function importMap(code, file) {
    const ext = path.extname(file.relPath).toLowerCase();
    const mimetype = MIME_BY_EXT[ext];
    if (!mimetype) throw new Error(`Unsupported file type ${ext}`);

    const filename = crypto.randomBytes(16).toString('hex') + ext;
    const target = path.join(CAVE_MAP_DIR, filename);
    await fs.copyFile(path.join(SURVEY_DIR, file.relPath), target);
    const { size } = await fs.stat(target);

    // path = the COPY: if the DB fails, uploadMap deletes that and the original survey stays safe
    await uploadMap(code, { filename, mimetype, size, path: target }, null, file.url);
}

async function main() {
    const manifest = JSON.parse(await fs.readFile(MANIFEST_PATH, 'utf8'));
    const { chosen, extras, noCode, mismatch } = buildPlan(manifest);

    console.log(`Manifest: ${manifest.length} files → ${chosen.size} cave codes get a map`);

    console.log(`\nExtra maps left out (one map per cave): ${extras.length}`);
    for (const { code, file } of extras) console.log(`  ${code}: using ${chosen.get(code).relPath}, left out ${file.relPath}`);

    console.log(`\nBy hand, filename and table disagree: ${mismatch.length}`);
    for (const file of mismatch) console.log(`  ${file.relPath} (table says ${file.codes.join(', ')})`);

    console.log(`\nBy hand, no code anywhere: ${noCode.length}`);
    for (const file of noCode) console.log(`  ${file.relPath}`);
        // Compare with the DB: which caves exist, and which already have a map
    const { rows } = await pool.query(
        `SELECT cave_code, cave_map_filename IS NOT NULL AS has_map
         FROM caves
         WHERE cave_deleted_at IS NULL AND cave_code = ANY($1)`,
        [[...chosen.keys()]]
    );
    const hasMap = new Map(rows.map(row => [row.cave_code, row.has_map]));
    const notInDb = [...chosen.keys()].filter(code => !hasMap.has(code));
    const alreadyHave = [...chosen.keys()].filter(code => hasMap.get(code) === true);
    const toImport = [...chosen].filter(([code]) => hasMap.get(code) === false);

    console.log(`\nNot in the database: ${notInDb.length}`);
    for (const code of notInDb) console.log(`  ${code} (${chosen.get(code).relPath})`);
    console.log(`\nAlready have a map, not touched: ${alreadyHave.length} ${alreadyHave.join(', ')}`);
    console.log(`Ready to import: ${toImport.length}`);
    if (process.argv.includes('--dry-run')) return;

    let imported = 0, failed = 0;
    for (const [code, file] of toImport) {
        try {
            await importMap(code, file);
            imported++;
        } catch (err) {
            failed++;
            console.error(`  FAILED ${code} (${file.relPath}): ${err.message}`);
        }
    }
    console.log(`\nDone. imported: ${imported}, failed: ${failed}`);
}

main()
    .catch(err => {
        console.error('Import stopped:', err.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end()); // close DB connections so the script exits by itself