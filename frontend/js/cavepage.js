const params = new URLSearchParams(window.location.search);
const code = params.get('code');
let isAdmin = false; // set in showAdminActions, only decides which buttons are drawn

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
function showImages(images, thumbnailId) { // thumbnailId = the photo shown on the map: admin's pick, else the oldest
    const box = document.getElementById('cave-images');
    box.textContent = ''; // runs again after an admin changes the photos, so clear the old ones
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
        box.appendChild(isAdmin ? buildAdminPhoto(img, image.image_id, image.image_id === thumbnailId) : img);
    }
}

// Survey map (FR-06.04). Image → shown inline, PDF → link (CSP blocks <object>/<embed>). Same protected-route rule as images
function showMap(cave) {
    const box = document.getElementById('cave-map');
    const credit = document.getElementById('cave-map-credit');
    box.textContent = ''; // runs again after an admin changes the map, so clear the old one
    credit.textContent = '';
    credit.hidden = true;
    document.getElementById('admin-map-remove-btn').hidden = !cave.has_map; // its parent stays hidden for everyone but admins
    if (!cave.has_map) {
        box.textContent = 'No survey map yet.';
        return;
    }

    // ?v= changes with every upload, so a replaced map never shows the old picture
    const mapUrl = `/api/cave/${encodeURIComponent(cave.cave_code)}/map?v=${encodeURIComponent(cave.cave_map_uploaded_at)}`;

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

function buildUserLink(username) {
    const link = document.createElement('a');
    link.href = `user.html?username=${encodeURIComponent(username)}`;
    link.textContent = username;
    return link;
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
        li.append(`${when}, ${entry.changelog_action} by `);
        if (entry.approved_by) {
            li.append(buildUserLink(entry.submitted_by), ', approved by ', buildUserLink(entry.approved_by));
        } else {
            li.append('admin ', buildUserLink(entry.submitted_by), ' (direct change)'); // no approver = admin changed it without a request
        }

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
    showImages(cave.images, cave.thumbnail_image_id);
    showMap(cave);
    showNearby(cave.nearby);
    
    // Trip PDF form with this cave already chosen
    const planTripLink = document.getElementById('plan-trip-link');
    planTripLink.href = `trip.html?code=${encodeURIComponent(cave.cave_code)}`;
    planTripLink.hidden = false;

    showFavorite(cave.is_favorite);
    showVisitTotals(cave.visits);
}

// FAVORITE
const favoriteBtn = document.getElementById('favorite-btn');
let isFavorite = false; // set once the cave has loaded

function showFavorite(value) {
    isFavorite = value;
    favoriteBtn.textContent = isFavorite ? 'Remove from favorites' : 'Add to favorites';
    favoriteBtn.hidden = false;
}

favoriteBtn.addEventListener('click', async () => {
    const message = document.getElementById('favorite-message');
    favoriteBtn.disabled = true; // one change at a time
    message.textContent = '';
    try {
        const res = await fetch(`/api/users/me/favorites/${encodeURIComponent(code)}`, { method: isFavorite ? 'DELETE' : 'POST' });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return showTermsModal(); // new terms were published while the page was open

        const data = await res.json();
        if (!res.ok) return message.textContent = data.error || 'Your favorites could not be changed.';

        showFavorite(data.data.is_favorite);
    } catch (err) {
        console.error(err);
        message.textContent = 'Something went wrong. Try again later.';
    } finally {
        favoriteBtn.disabled = false;
    }
});

// VISITS
const visitForm = document.getElementById('visit-form');
visitForm.elements.visit_date.max = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }); // today in Thailand as YYYY-MM-DD, same rule as the server

function showVisitTotals({ total_visits, total_visitors }) {
    document.getElementById('visit-totals').textContent = `Logged visits: ${total_visits}, different visitors: ${total_visitors}`;
    document.getElementById('visit-section').hidden = false;
}

// Own try/catch: the visit is already saved, so a failure here must not look like a failed save
async function reloadVisitTotals() {
    try {
        const res = await fetch(`/api/cave/${encodeURIComponent(code)}`);
        if (res.ok) showVisitTotals((await res.json()).data.visits);
    } catch (err) {
        console.error(err); // the old totals stay until the next page load
    }
}

visitForm.addEventListener('submit', async (e) => {
    e.preventDefault(); // no page reload, and the note never ends up in the URL
    const saveBtn = document.getElementById('visit-save-btn');
    const message = document.getElementById('visit-message');

    saveBtn.disabled = true; // a double click would log the visit twice
    message.textContent = 'Saving...';
    try {
        const res = await fetch('/api/users/me/visits', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cave_code: code,
                visit_date: visitForm.elements.visit_date.value,
                visit_note: visitForm.elements.visit_note.value
            })
        });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) {
            message.textContent = '';
            return showTermsModal(); // new terms were published while the page was open
        }

        const data = await res.json();
        if (!res.ok) return message.textContent = data.error || 'Your visit could not be saved.';

        visitForm.reset();
        message.textContent = 'Visit saved.';
        await reloadVisitTotals();
    } catch (err) {
        console.error(err);
        message.textContent = 'Something went wrong. Try again later.';
    } finally {
        saveBtn.disabled = false;
    }
});

async function loadCave() {
    try {
        const res = await fetch(`/api/cave/${encodeURIComponent(code)}`);
        if (res.status === 401) return window.location.href = 'login.html'; // not logged in
        if (res.status === 403) return showTermsModal(); // terms not accepted (blocked accounts get bounced to login from there)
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

// Result or error of any admin tool on this page
function showAdminMessage(text) {
    document.getElementById('admin-message').textContent = text;
}

// Admins edit and delete directly, no request needed. The API checks the role too
function showAdminActions() {
    isAdmin = true;
    document.getElementById('admin-edit-link').href = `request.html?type=EDIT&code=${encodeURIComponent(code)}`;
    document.getElementById('admin-delete-btn').addEventListener('click', deleteCave);
    document.getElementById('admin-photos-btn').addEventListener('click', uploadCavePhotos);
    document.getElementById('admin-map-btn').addEventListener('click', uploadCaveMap);
    document.getElementById('admin-map-remove-btn').addEventListener('click', removeCaveMap);
    document.getElementById('admin-actions').hidden = false;
}

// Soft delete, then back to the map because this page no longer exists
async function deleteCave() {
    if (!confirm(`Delete cave ${code}? It will disappear for everyone.`)) return;

    const deleteBtn = document.getElementById('admin-delete-btn');
    deleteBtn.disabled = true; // no double delete from a double click
    showAdminMessage('Deleting...');
    try {
        const res = await fetch(`/api/admin/caves/${encodeURIComponent(code)}`, { method: 'DELETE' });
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) {
            const data = await res.json();
            return showAdminMessage(data.error || 'Cave could not be deleted.');
        }
        window.location.href = 'map.html';
    } catch (err) {
        console.error(err);
        showAdminMessage('Something went wrong. Try again later.');
    } finally {
        deleteBtn.disabled = false;
    }
}

// Draws the photos again after an admin changed them, without reloading the page
async function reloadImages() {
    const res = await fetch(`/api/cave/${encodeURIComponent(code)}`);
    if (!res.ok) throw new Error('Could not reload the photos');
    const data = await res.json();
    showImages(data.data.images, data.data.thumbnail_image_id);
}

// One photo per call (field "image"). A refused photo doesn't stop the others
async function uploadCavePhotos() {
    const input = document.getElementById('admin-photos');
    const files = [...input.files];
    if (files.length === 0) return showAdminMessage('Choose a photo first.');

    const uploadBtn = document.getElementById('admin-photos-btn');
    uploadBtn.disabled = true; // no double upload from a double click
    showAdminMessage('Uploading...');
    const failed = [];
    try {
        for (const file of files) {
            const formData = new FormData();
            formData.append('image', file); // no Content-Type header: the browser sets multipart + boundary itself
            try {
                const res = await fetch(`/api/admin/caves/${encodeURIComponent(code)}/images`, { method: 'POST', body: formData });
                if (res.status === 401) return window.location.href = 'login.html';
                if (!res.ok) {
                    const data = await res.json();
                    failed.push(`${file.name} (${data.error})`);
                }
            } catch (err) {
                console.error(err);
                failed.push(`${file.name} (upload failed)`);
            }
        }

        input.value = ''; // so the same photos aren't sent twice
        const saved = files.length - failed.length;
        showAdminMessage(`${saved} photo(s) uploaded.${failed.length ? ` Failed: ${failed.join(', ')}` : ''}`);
        if (saved > 0) await reloadImages();
    } catch (err) {
        console.error(err);
        showAdminMessage('Could not refresh the photos. Reload the page to see them.');
    } finally {
        uploadBtn.disabled = false;
    }
}

// Runs one admin change on a photo, then draws the photos again
async function changePhoto(button, url, options, doneText) {
    button.disabled = true; // no double click
    try {
        const res = await fetch(url, options);
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) {
            const data = await res.json();
            return showAdminMessage(data.error || 'Photo could not be changed.');
        }
        await reloadImages();
        showAdminMessage(doneText);
    } catch (err) {
        console.error(err);
        showAdminMessage('Something went wrong. Reload the page and check the photo.');
    } finally {
        button.disabled = false;
    }
}

// One photo with its admin buttons under it
function buildAdminPhoto(img, imageId, isThumbnail) {
    const box = document.createElement('div');

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.textContent = 'Delete photo';
    deleteBtn.addEventListener('click', () => {
        if (!confirm('Delete this photo? This cannot be undone.')) return;
        changePhoto(deleteBtn, `/api/admin/images/${imageId}`, { method: 'DELETE' }, 'Photo deleted.');
    });

    const thumbnailBtn = document.createElement('button');
    thumbnailBtn.type = 'button';
    thumbnailBtn.textContent = isThumbnail ? 'Current thumbnail' : 'Use as thumbnail';
    thumbnailBtn.disabled = isThumbnail;
    thumbnailBtn.addEventListener('click', () => {
        changePhoto(thumbnailBtn, `/api/admin/caves/${encodeURIComponent(code)}/thumbnail`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image_id: imageId })
        }, 'Thumbnail changed.');
    });

    box.append(img, thumbnailBtn, deleteBtn);

    return box;
}

// Sends one map change (upload or remove), then draws the map again. Returns true when it was saved
async function changeMap(options, doneText) {
    const buttons = [document.getElementById('admin-map-btn'), document.getElementById('admin-map-remove-btn')];
    for (const button of buttons) button.disabled = true; // no upload and remove at the same time
    showAdminMessage('Saving...');
    let saved = false;
    try {
        const caveUrl = `/api/cave/${encodeURIComponent(code)}`;
        const res = await fetch(`/api/admin/caves/${encodeURIComponent(code)}/map`, options);
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) {
            const data = await res.json();
            showAdminMessage(data.error || 'Map could not be changed.');
            return saved;
        }
        saved = true;

        const caveRes = await fetch(caveUrl);
        if (!caveRes.ok) throw new Error('Could not reload the map');
        showMap((await caveRes.json()).data);
        showAdminMessage(doneText);
    } catch (err) {
        console.error(err);
        showAdminMessage('Something went wrong. Reload the page and check the map.');
    } finally {
        for (const button of buttons) button.disabled = false;
    }
    return saved;
}

async function uploadCaveMap() {
    const input = document.getElementById('admin-map');
    if (input.files.length === 0) return showAdminMessage('Choose a map file first.');

    const hasMap = !document.getElementById('admin-map-remove-btn').hidden;
    if (hasMap && !confirm('Replace the current survey map? The old file is deleted and cannot be restored.')) return;

    const formData = new FormData();
    formData.append('map', input.files[0]); // the server expects the field name "map"
    if (await changeMap({ method: 'POST', body: formData }, 'Survey map saved.')) input.value = '';
}

function removeCaveMap() {
    if (!confirm('Remove the survey map? The file is deleted and cannot be restored.')) return;
    changeMap({ method: 'DELETE' }, 'Survey map removed.');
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
            showAdminActions();
            loadChangelog();
        }
    } catch (err) {
        console.error(err);
    }
}

showRoleSections().then(loadCave); // role first, so the photos are drawn with the admin buttons