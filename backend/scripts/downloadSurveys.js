// node scripts/downloadSurveys.js   (run from backend/)
// One-time download of cave surveys from thailandcaves.shepton.org.uk 
// Saves files into backend/content/surveys/<province>/ + manifest.json. Touches NO database (import is importSurveyMaps.js)
// Safe to re-run: files already on disk are skipped, so a crash just means run it again
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BASE_URL = 'https://www.thailandcaves.shepton.org.uk';
const INDEX_PATH = '/cave-surveys';
const FILES_PREFIX = '/files/cavesurveys/'; // every survey file lives under here
const OUT_DIR = path.join(__dirname, '../content/surveys');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const DELAY_MS = 10_000; // robots.txt says Crawl-delay: 10
const USER_AGENT = 'ThamCentral-survey-import/1.0 (one-time import)';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Every request to their server goes through here: wait 10 s FIRST, then fetch. No way to forget the delay
async function politeFetch(url) {
    await sleep(DELAY_MS);
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    return res;
}

const SITE_HOST = 'thailandcaves.shepton.org.uk';

// Every link on a page, turned into a full URL. Relative, http, https, with or without www all handled
// Only keeps links to Martin's own site
function getLinks(html) {
    const links = [];
    for (const match of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
        try {
            const url = new URL(match[1].replace(/&amp;/g, '&'), BASE_URL);
            if (url.hostname.replace(/^www\./, '') === SITE_HOST) links.push(url);
        } catch {
            // not a real URL (mailto:, javascript:, broken), skip
        }
    }
    return links;
}

// Level 1: /cave-surveys → list of province page URLs
async function findProvincePages() {
    const res = await politeFetch(BASE_URL + INDEX_PATH);
    const html = await res.text();

    const pages = new Set(); // Set = no duplicates
    for (const url of getLinks(html)) {
        // /cave-surveys-chiang-mai style, plus /node/166 style (Phayao, Suphanburi)
        if (/^\/cave-surveys-[a-z0-9-]+\/?$/i.test(url.pathname) || /^\/node\/\d+\/?$/.test(url.pathname)) {
            pages.add(BASE_URL + url.pathname); // always fetch over https, drop ?query and #anchor
        }
    }
    return [...pages];
}

// Level 2: one province page → every survey file linked on it
// Returns [{ url, relPath, codes }]. codes come from the table row next to the link, more reliable than the filename
async function findSurveyFiles(pageUrl) {
    const res = await politeFetch(pageUrl);
    const html = await res.text();

    const files = new Map(); // key = relPath, so a file linked by several caves is kept once
    for (const row of html.split(/<tr\b/i)) { // one chunk per table row
        const codes = row.replace(/<[^>]*>/g, ' ').match(/\b[A-Z]{2,3}\d{4}\b/g) || []; // tags removed, only visible text

        for (const url of getLinks(row)) {
            if (!url.pathname.toLowerCase().startsWith(FILES_PREFIX)) continue;

            const rest = decodeURIComponent(url.pathname.slice(FILES_PREFIX.length)); // 'chiangmai/cm0223-cm0224.jpg'
            // Clean every folder/file name: no '..' or empty parts, so nothing can be written outside OUT_DIR
            const parts = rest.split('/').map(part => path.basename(part)).filter(part => part && part !== '.' && part !== '..');
            if (parts.length === 0) continue;

            const relPath = parts.join('/');
            const known = files.get(relPath)?.codes || []; // same file in an earlier row = another cave
            files.set(relPath, { url: BASE_URL + url.pathname, relPath, codes: [...new Set([...known, ...codes])] });
        }
    }
    return [...files.values()];
}

// Download one file. Skips it if it's already on disk (re-runs are cheap)
// Writes to .part first, then renames: a crash halfway never leaves a broken file that looks "done"
async function downloadFile(file) {
    const target = path.join(OUT_DIR, ...file.relPath.split('/'));
    try {
        const stat = await fs.stat(target);
        if (stat.size > 0) return { status: 'skipped', size: stat.size };
    } catch {
        // not there yet, download it
    }

    const res = await politeFetch(file.url);
    const buffer = Buffer.from(await res.arrayBuffer());

    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target + '.part', buffer);
    await fs.rename(target + '.part', target);
    return { status: 'downloaded', size: buffer.length };
}

async function main() {
    const DRY_RUN = process.argv.includes('--dry-run'); // list files only, download nothing
    await fs.mkdir(OUT_DIR, { recursive: true });

    // Level 1
    const pages = await findProvincePages();
    console.log(`Found ${pages.length} province pages`);

    // Level 2: collect every file from every page, one Map so a file on two pages is downloaded once
    const allFiles = new Map();
    for (const page of pages) {
        try {
            const files = await findSurveyFiles(page);
            for (const f of files) if (!allFiles.has(f.relPath)) allFiles.set(f.relPath, { ...f, page });
            console.log(`  ${page} → ${files.length} files`);
        } catch (err) {
            console.error(`  FAILED page ${page}: ${err.message}`); // one bad page doesn't stop the rest
        }
    }
    console.log(`Total unique files: ${allFiles.size} (about ${Math.ceil(allFiles.size * DELAY_MS / 60000)} min at 10 s each)`);
    const noCode = [...allFiles.values()].filter(f => f.codes.length === 0);
    const caveCodes = new Set([...allFiles.values()].flatMap(f => f.codes));
    console.log(`Caves covered: ${caveCodes.size}, files without a code: ${noCode.length}`);
    for (const f of noCode) console.log(`  no code: ${f.relPath}`);
    if (DRY_RUN) return;

    // Download
    const manifest = [];
    let downloaded = 0, skipped = 0, failed = 0, i = 0;
    for (const file of allFiles.values()) {
        i++;
        try {
            const { status, size } = await downloadFile(file);
            status === 'downloaded' ? downloaded++ : skipped++;
            manifest.push({ url: file.url, relPath: file.relPath, codes: file.codes, page: file.page, size });
            console.log(`[${i}/${allFiles.size}] ${status} ${file.relPath}`);
        } catch (err) {
            failed++;
            console.error(`[${i}/${allFiles.size}] FAILED ${file.relPath}: ${err.message}`);
        }
    }

    await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    console.log(`\nDone. downloaded: ${downloaded}, already had: ${skipped}, failed: ${failed}`);
    console.log(`Manifest: ${MANIFEST_PATH} (${manifest.length} files)`);
}

main().catch(err => {
    console.error('Crawler stopped:', err.message);
    process.exit(1);
});