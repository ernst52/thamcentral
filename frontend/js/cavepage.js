const params = new URLSearchParams(window.location.search);
const code = params.get('code');

// Shown when a field is empty, so the page never has blank gaps
const EMPTY = 'Not recorded';

// Readable text for land status (BRL-04: anything but OPEN gets the banner)
const LAND_STATUS_TEXT = {
    OPEN: 'Open',
    RESTRICTED: 'Restricted access',
    PERMIT_REQUIRED: 'Permit required',
    CLOSED: 'Closed',
    UNKNOWN: 'Land status unknown'
};

// Puts text in an element by id. textContent only, never innerHTML (no XSS from cave data)
function setText(id, value) {
    const empty = value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
    document.getElementById(id).textContent = empty ? EMPTY : (Array.isArray(value) ? value.join(', ') : value);
}

// pg sends DECIMAL as a string ("120.50"), Number() drops the trailing zeros
function meters(value) {
    return value === null ? null : `${Number(value)} m`;
}

function showLandBanner(cave) {
    if (cave.cave_land_status === 'OPEN') return; // stays hidden
    document.getElementById('land-banner-title').textContent =
        `Warning: ${LAND_STATUS_TEXT[cave.cave_land_status] || cave.cave_land_status}. Check access before visiting.`;
    document.getElementById('land-banner-note').textContent = cave.cave_land_status_note || '';
    document.getElementById('land-banner').hidden = false;
}

// Images load through the protected route: the browser sends the jwt cookie with <img> on the same site (NFR-07)
function showImages(images) {
    const box = document.getElementById('cave-images');
    if (images.length === 0) {
        box.textContent = 'No images yet.';
        return;
    }
    for (const image of images) {
        const img = document.createElement('img');
        img.src = `/api/cave/images/${image.image_id}`;
        img.alt = `Photo of the cave (image ${image.image_id})`;
        img.loading = 'lazy'; // don't download every photo before the user scrolls to them
        img.width = 300;
        box.appendChild(img);
    }
}

// Survey map (FR-06.04). Image → shown inline, PDF → link (CSP blocks <object>/<embed>). Same protected-route rule as images
function showMap(cave) {
    const box = document.getElementById('cave-map');
    if (!cave.has_map) {
        box.textContent = 'No survey map yet.';
        return;
    }

    const mapUrl = `/api/cave/${encodeURIComponent(cave.cave_code)}/map`;

    if (cave.cave_map_mime === 'application/pdf') {
        const link = document.createElement('a');
        link.href = mapUrl;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Open survey map (PDF)';
        box.appendChild(link);
    } else {
        const link = document.createElement('a'); // click the picture to open it full size
        link.href = mapUrl;
        link.target = '_blank';
        link.rel = 'noopener';
        const img = document.createElement('img');
        img.src = mapUrl;
        img.alt = `Survey map of ${cave.cave_name}`;
        img.style.maxWidth = '100%';
        link.appendChild(img);
        box.appendChild(link);
    }

    showMapCredit(cave.cave_map_source_url);
}

// Credit for imported surveys. Only real http(s) links, so a bad value can't become a javascript: link
function showMapCredit(sourceUrl) {
    if (!sourceUrl) return; // admin upload, no credit line
    let url;
    try { url = new URL(sourceUrl); } catch { return; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;

    const credit = document.getElementById('cave-map-credit');
    const link = document.createElement('a');
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = url.hostname.endsWith('shepton.org.uk') ? 'Shepton Mallet Caving Club' : url.hostname;
    credit.append('Source: ', link);
    credit.hidden = false;
}

// Nearby list, nearest first from the API (FR-03.06). Warning mark if land isn't OPEN
function showNearby(nearby) {
    const list = document.getElementById('cave-nearby');
    if (nearby.length === 0) {
        const li = document.createElement('li');
        li.textContent = 'No other caves within 10 km.';
        list.appendChild(li);
        return;
    }
    for (const n of nearby) {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = `cavepage.html?code=${encodeURIComponent(n.cave_code)}`;
        link.textContent = `${n.cave_code} - ${n.cave_name}`;
        li.appendChild(link);

        const warning = n.cave_land_status === 'OPEN' ? '' : ` (${LAND_STATUS_TEXT[n.cave_land_status] || n.cave_land_status})`;
        li.append(` ${Number(n.distance_km)} km${warning}`);
        list.appendChild(li);
    }
}

// One value inside a changelog entry. Same "Not recorded" rule as the rest of the page
function changeValue(value) {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return EMPTY;
    return Array.isArray(value) ? value.join(', ') : String(value);
}

// Change history (FR-06.08, .10): when, what, who sent it, who approved it. textContent only, the values are user input
function showChangelog(entries) {
    const list = document.getElementById('cave-changelog');
    if (entries.length === 0) {
        const li = document.createElement('li');
        li.textContent = 'No changes recorded yet.';
        list.appendChild(li);
        return;
    }

    for (const entry of entries) {
        const li = document.createElement('li');
        const when = new Date(entry.changelog_created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
        const who = entry.approved_by
            ? `by ${entry.submitted_by}, approved by ${entry.approved_by}`
            : `by admin ${entry.submitted_by} (direct change)`; // no approver = admin changed it without a request
        li.textContent = `${when}, ${entry.changelog_action} ${who}`;

        // One line per changed field, plus photos / delete notes
        const details = document.createElement('ul');
        for (const [field, change] of Object.entries(entry.changelog_changes)) {
            const item = document.createElement('li');
            const label = field.replace(/^cave_/, '').replaceAll('_', ' '); // cave_land_status → land status
            item.textContent = `${label}: ${changeValue(change.old)} → ${changeValue(change.new)}`;
            details.appendChild(item);
        }
        if (entry.changelog_images_added > 0) {
            const item = document.createElement('li');
            item.textContent = `${entry.changelog_images_added} photo(s) added`;
            details.appendChild(item);
        }
        if (entry.changelog_action === 'DELETE') {
            const item = document.createElement('li');
            item.textContent = 'Cave removed from the list';
            details.appendChild(item);
        }

        li.appendChild(details);
        list.appendChild(li);
    }
}

function showCave(cave) {
    document.getElementById('cave-title').textContent = `${cave.cave_code} - ${cave.cave_name}`;
    document.getElementById('cave-synonyms').textContent =
        cave.cave_synonym && cave.cave_synonym.length ? `Also known as: ${cave.cave_synonym.join(', ')}` : '';
    setText('local', [cave.cave_locality, cave.cave_province].filter(Boolean)); // "Locality, Province"

    setText('cave-coords', cave.cave_latitude !== null ? `${Number(cave.cave_latitude)}, ${Number(cave.cave_longitude)}` : null);
    setText('cave-length', meters(cave.cave_length));
    setText('cave-depth', meters(cave.cave_depth));
    setText('cave-exploration', cave.cave_exploration_status);
    setText('cave-perspect', cave.cave_perspect);
    setText('cave-tags', cave.cave_tags);
    setText('cave-land-status', LAND_STATUS_TEXT[cave.cave_land_status]);
    setText('cave-difficulty', cave.cave_difficulty); // null until an admin sets it (BRL-09)
    setText('cave-skills', cave.cave_required_skills);
    setText('cave-risk', cave.cave_risk);
    setText('cave-condition', cave.cave_condition);
    setText('cave-accessibility', cave.cave_accessibility);
    setText('cave-airflow', cave.cave_airflow);
    setText('cave-geo', cave.cave_geo_hydro);

    setText('cave-description', cave.cave_description);
    setText('cave-directions', cave.cave_position);
    setText('cave-history', cave.cave_history);

    showLandBanner(cave);
    showImages(cave.images);
    showMap(cave);
    showNearby(cave.nearby);
    
    // Trip PDF form with this cave already chosen
    const planTripLink = document.getElementById('plan-trip-link');
    planTripLink.href = `trip.html?code=${encodeURIComponent(cave.cave_code)}`;
    planTripLink.hidden = false;
}

async function loadCave() {
    try {
        const res = await fetch(`/api/cave/${encodeURIComponent(code)}`);
        if (res.status === 401) return window.location.href = 'login.html'; // not logged in
        if (res.status === 403) return window.location.href = 'terms.html'; // terms not accepted (blocked accounts get bounced to login from there)
        if (!res.ok) throw new Error('Cave not found');
        const data = await res.json();

        showCave(data.data);
    } catch (err) {
        console.error(err);
        document.getElementById('cave-title').textContent = 'Cave not found';
    }
}

// Only called for CONTRIBUTOR + ADMIN. The API checks the role too, this just avoids a pointless 403
async function loadChangelog() {
    try {
        const res = await fetch(`/api/cave/${encodeURIComponent(code)}/changelog`);
        if (!res.ok) return; // 404 cave / 403 role: section just stays hidden
        const data = await res.json();

        showChangelog(data.data);
        document.getElementById('changelog-section').hidden = false;
    } catch (err) {
        console.error(err);
    }
}

// FR-06.12: edit + delete request links, contributors only. Admins edit directly, members can't send requests
function showContributorActions() {
    const caveCode = encodeURIComponent(code);
    document.getElementById('suggest-edit-link').href = `request.html?type=EDIT&code=${caveCode}`;
    document.getElementById('request-delete-link').href = `request.html?type=DELETE&code=${caveCode}`;
    document.getElementById('contributor-actions').hidden = false;
}

// One /me call decides the role-based parts of the page
// MEMBER → contributor invite (FR-05.16). CONTRIBUTOR / ADMIN → change history (FR-06.08)
async function showRoleSections() {
    try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) return; // loadCave already handles 401/403 redirects, everything just stays hidden
        const data = await res.json();
        const role = data.data.user_role;

        if (role === 'MEMBER') {
            document.getElementById('contributor-invite').hidden = false;
        } else if (role === 'CONTRIBUTOR') {
            showContributorActions();
            loadChangelog();
        } else if (role === 'ADMIN') {
            loadChangelog();
        }
    } catch (err) {
        console.error(err);
    }
}

loadCave();
showRoleSections();