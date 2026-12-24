const params = new URLSearchParams(window.location.search);
const type = (params.get('type') || '').toUpperCase(); // ADD | EDIT | DELETE
const code = params.get('code');                      // EDIT + DELETE
const TYPES = ['ADD', 'EDIT', 'DELETE'];

const form = document.getElementById('request-form');
const caveFields = document.getElementById('cave-fields');
const message = document.getElementById('request-message');

// Every cave input/select/textarea in the form. name = DB column (see request.html)
const fieldInputs = caveFields.querySelectorAll('[name]');

// Form values as they were when the page loaded. Step 4 compares against these, so EDIT only sends what changed
let originalValues = {};
let isAdmin = false; // set in initPage. Admins save directly, contributors send a request

function showMessage(text) {
    message.textContent = text; // textContent: API error messages are shown as plain text
}

// Stops the page with a message: no form, nothing to send
function blockPage(text) {
    form.hidden = true;
    showMessage(text);
}

// A DB value as the text an input shows. Arrays → "SRT, Swimming", DECIMAL "120.50" → "120.5", null → ""
function toInputValue(value, kind) {
    if (value === null || value === undefined) return '';
    if (kind === 'list') return Array.isArray(value) ? value.join(', ') : '';
    if (kind === 'number') return String(Number(value));
    return String(value);
}

// Snapshot of every field as plain text: { cave_name: "Tham Lod", cave_depth: "62.5", ... }
function readFormValues() {
    const values = {};
    for (const input of fieldInputs) values[input.name] = input.value.trim();
    return values;
}

// EDIT: put the cave's current data in the form (UC-10 step 3)
function fillForm(cave) {
    for (const input of fieldInputs) {
        input.value = toInputValue(cave[input.name], input.dataset.kind);
    }
}

// 77 options from provinces.js. Must run BEFORE fillForm, or EDIT can't select the cave's current province
function fillProvinceOptions() {
    const select = form.elements.cave_province;
    for (const province of THAI_PROVINCES) {
        const option = document.createElement('option');
        option.value = province;
        option.textContent = province;
        select.appendChild(option);
    }
}

// Title, hidden parts and required fields depend on the type
function setupPage(cave) {
    fillProvinceOptions();
    const title = document.getElementById('request-title');
    const caveLabel = cave ? `${cave.cave_code} - ${cave.cave_name}` : '';

    if (type === 'ADD') {
        title.textContent = 'Propose a new cave';
        form.elements.cave_name.required = true;     // FR-06.14: name + province before sending
        form.elements.cave_province.required = true;
        document.getElementById('province-star').hidden = false;
        form.elements.cave_latitude.value = params.get('lat') || '';  // picked on the map (FR-06.14)
        form.elements.cave_longitude.value = params.get('lng') || '';
    }

    if (type === 'EDIT') {
        title.textContent = `Suggest an edit: ${caveLabel}`;
        document.getElementById('edit-hint').hidden = false;
        fillForm(cave);
    }

    if (type === 'DELETE') {
        title.textContent = `Request deletion: ${caveLabel}`;
        caveFields.hidden = true;
        document.getElementById('photo-fields').hidden = true;
        document.getElementById('reason-label').textContent = 'Why should this cave be removed? *';
        document.getElementById('request-reason').required = true; // FR-06.15
    }

    document.getElementById('request-intro').textContent =
        'An admin checks every request before anything changes on the cave.';
        
    if (isAdmin) { // saves directly, so nothing about requests or reviews
        title.textContent = type === 'ADD' ? 'Add a new cave' : `Edit cave: ${caveLabel}`;
        if (type === 'ADD') {
            document.getElementById('code-field').hidden = false;
            form.elements.cave_code.required = true;
        }
        document.getElementById('request-intro').textContent = 'Changes are saved right away and added to the change history.';
        document.getElementById('photo-fields').hidden = true;
        document.getElementById('request-reason').closest('label').hidden = true;
        document.getElementById('submit-btn').textContent = 'Save changes';
        form.elements.cave_name.required = true;
    }

    if (code) document.getElementById('back-link').href = `cavepage.html?code=${encodeURIComponent(code)}`;

    originalValues = readFormValues(); // AFTER filling, so untouched fields count as "not changed"
}

// Form text → what the API expects. Empty → null (= clear the field), lists → arrays, numbers → numbers
function toApiValue(text, kind) {
    if (text === '') return null;
    if (kind === 'list') {
        const items = text.split(',').map(item => item.trim()).filter(Boolean);
        return items.length ? items : null;
    }
    if (kind === 'number') return Number(text);
    return text;
}

// request_data for ADD (every filled field) or EDIT (only fields that differ from when the page loaded)
function buildRequestData() {
    const current = readFormValues();
    const data = {};
    for (const input of fieldInputs) {
        const text = current[input.name];
        if (type === 'ADD' && text === '') continue;                     // nothing typed, nothing to propose
        if (type === 'EDIT' && text === originalValues[input.name]) continue; // untouched
        data[input.name] = toApiValue(text, input.dataset.kind);
    }
    return data;
}

// POST /api/requests (FR-06.05). Returns the created request, or null after showing why it failed
async function sendRequest(body) {
    const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (res.status === 401) { window.location.href = 'login.html'; return null; }

    const data = await res.json();
    if (!res.ok) { // 400 Joi message, 403 role/terms, 404 cave gone
        showMessage(data.error || 'Request could not be sent.');
        return null;
    }
    return data.data; // { request_id, request_type, request_status: 'PENDING', ... }
}

const MAX_PHOTOS = 5;                  // same limits as the server (FR-06.06)
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Checked BEFORE the request is created, so a bad photo doesn't leave a half-sent request. Returns an error text or null
function checkPhotos(files) {
    if (files.length > MAX_PHOTOS) return `You can add at most ${MAX_PHOTOS} photos.`;
    for (const file of files) {
        if (!PHOTO_TYPES.includes(file.type)) return `${file.name}: only JPG, PNG or WebP.`;
        if (file.size > MAX_PHOTO_BYTES) return `${file.name}: bigger than 5 MB.`;
    }
    return null;
}

// POST /api/requests/:id/images, one photo per call (field "image"). Returns the names of photos that failed
async function uploadPhotos(requestId, files) {
    const failed = [];
    for (const file of files) { // one at a time, so the server's "max 5" count stays right
        const formData = new FormData();
        formData.append('image', file); // no Content-Type header: the browser sets multipart + boundary itself
        try {
            const res = await fetch(`/api/requests/${requestId}/images`, { method: 'POST', body: formData });
            if (!res.ok) failed.push(file.name);
        } catch (err) {
            console.error(err);
            failed.push(file.name);
        }
    }
    return failed;
}

// Admin save: POST /api/admin/caves (ADD) or PATCH /api/admin/caves/:code (EDIT, only the changed fields). Opens the cave page when saved
async function saveCave() {
    const data = buildRequestData();
    if (Object.keys(data).length === 0) return showMessage('Nothing changed yet. Edit a field first.');

    const submitBtn = document.getElementById('submit-btn');
    submitBtn.disabled = true; // no double save from a double click
    showMessage('Saving...');
    try {
        const isAdd = type === 'ADD';
        const res = await fetch(isAdd ? '/api/admin/caves' : `/api/admin/caves/${encodeURIComponent(code)}`, {
            method: isAdd ? 'POST' : 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        if (res.status === 401) return window.location.href = 'login.html';
        const result = await res.json();
        if (!res.ok) { // 400 Joi message, 403 not an admin, 404 cave gone, 409 code already used
            return showMessage(result.error || 'Cave could not be saved.');
        }
        window.location.href = `cavepage.html?code=${encodeURIComponent(result.data.cave_code)}`; // from the server: it uppercases a new code
    } catch (err) {
        console.error(err);
        showMessage('Something went wrong. Try again later.');
    } finally {
        submitBtn.disabled = false;
    }
}

form.addEventListener('submit', async (e) => {
    e.preventDefault(); // no page reload
    if (isAdmin) return saveCave(); // straight to the cave, no request
    const submitBtn = document.getElementById('submit-btn');

    const body = { request_type: type };
    if (type !== 'ADD') body.cave_code = code;
    if (type !== 'DELETE') body.request_data = buildRequestData();

    const reason = document.getElementById('request-reason').value.trim();
    if (reason) body.request_reason = reason;

    const photos = type === 'DELETE' ? [] : [...document.getElementById('photos').files]; // DELETE can't have photos
    if (type === 'EDIT' && Object.keys(body.request_data).length === 0 && photos.length === 0) {
        return showMessage('Nothing changed yet. Edit a field or add a photo first.');
    }
    const photoError = checkPhotos(photos);
    if (photoError) return showMessage(photoError);

    submitBtn.disabled = true; // no double requests from a double click
    showMessage('Sending...');
    try {
        const request = await sendRequest(body);
        if (!request) return;

        let failed = [];
        if (photos.length > 0) {
            showMessage(`Request #${request.request_id} sent. Uploading photos...`);
            failed = await uploadPhotos(request.request_id, photos);
        }

        form.hidden = true; // the request exists now, sending again would make a duplicate
        showMessage(failed.length === 0
            ? `Request #${request.request_id} sent. An admin will review it.`
            : `Request #${request.request_id} sent, but these photos failed: ${failed.join(', ')}. Tell an admin if they matter.`);
    } catch (err) {
        console.error(err);
        showMessage('Something went wrong. Try again later.');
    } finally {
        submitBtn.disabled = false;
    }
});

async function initPage() {
    if (!TYPES.includes(type) || (type !== 'ADD' && !code)) {
        return blockPage('Invalid link. Open this page from a cave page or the map.');
    }

    try {
        // Who is this? Only contributors may send requests (FR-06.16). The API checks too, this is just a clear message
        const meRes = await fetch('/api/auth/me');
        if (meRes.status === 401) return window.location.href = 'login.html';
        if (!meRes.ok) return blockPage('Could not check your account. Try again later.');

        const user = (await meRes.json()).data;
        const role = user.user_role;
         isAdmin = role === 'ADMIN';
        if (isAdmin && type === 'DELETE') return blockPage('Admins delete caves directly: use the cave popup on the map.');
        if (!isAdmin && role !== 'CONTRIBUTOR') return blockPage('Only contributors can suggest changes. Ask an admin if you want to help.');
        if (!user.terms_accepted) return showTermsModal(); // now, not after filling in the whole form

        // EDIT + DELETE need the cave as it is now
        let cave = null;
        if (type !== 'ADD') {
            const caveRes = await fetch(`/api/cave/${encodeURIComponent(code)}`);
            if (caveRes.status === 401) return window.location.href = 'login.html';
            if (caveRes.status === 403) return showTermsModal();
            if (!caveRes.ok) return blockPage('Cave not found. It may have been removed.');
            cave = (await caveRes.json()).data;
        }

        setupPage(cave);
    } catch (err) {
        console.error(err);
        blockPage('Something went wrong. Try again later.');
    }
}

initPage();