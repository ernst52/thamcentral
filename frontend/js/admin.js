const message = document.getElementById('admin-message');

// stats = the answer of GET /api/admin/stats: { caves, users, requests }
function showStats({ caves, users, requests }) {
    const lines = [
        `Requests waiting for review: ${requests.pending}`,
        `Caves: ${caves.live} live, ${caves.deleted} deleted`,
        `Users: ${users.active} active, ${users.pending} pending, ${users.suspended} suspended, ${users.revoked} revoked`
    ];
    document.getElementById('stats-list').replaceChildren(...lines.map(line => {
        const li = document.createElement('li');
        li.textContent = line;
        return li;
    }));
}

async function loadStats() {
    try {
        const res = await fetch('/api/admin/stats');
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return message.textContent = 'This page is for admins only.';
        if (!res.ok) return message.textContent = 'Could not load the dashboard. Try again later.';

        showStats((await res.json()).data);
        message.textContent = '';
        document.getElementById('admin-content').hidden = false;
    } catch (err) {
        console.error(err);
        message.textContent = 'Something went wrong. Try again later.';
    }
}

// CHANGE REQUESTS
const requestsStatus = document.getElementById('requests-status');
const requestsMessage = document.getElementById('requests-message');
const requestsList = document.getElementById('requests-list');

function showValue(value) {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) return 'Not recorded';
    return Array.isArray(value) ? value.join(', ') : String(value);
}

// request = the answer of GET /api/admin/requests/:id. Returns the text lines to show
function reviewLines(request) {
    // current_cave is the cave as it is NOW, so old → new only makes sense before the decision
    const compare = request.request_type === 'EDIT' && request.request_status === 'PENDING';

    const lines = Object.entries(request.request_data || {}).map(([field, value]) => { // DELETE has no data
        const label = field.replace(/^cave_/, '').replaceAll('_', ' '); // cave_land_status → land status
        return compare
            ? `${label}: ${showValue(request.current_cave[field])} → ${showValue(value)}`
            : `${label}: ${showValue(value)}`;
    });

    if (request.request_type === 'DELETE') lines.push('Asks to remove this cave from the list');
    else if (lines.length === 0) lines.push('No field changes');
    if (request.reviewed_by) lines.push(`Reviewed by ${request.reviewed_by}`);
    if (request.request_review_note) lines.push(`Review note: ${request.request_review_note}`);
    return lines;
}

// Sends the admin's decision. action = 'reject' or 'approve'. output = where an error is shown
async function sendDecision(requestId, action, body, button, output) {
    button.disabled = true; // no double click
    output.textContent = 'Saving...';
    try {
        const res = await fetch(`/api/admin/requests/${requestId}/${action}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.ok) {
            loadStats(); // the numbers changed too
            loadRequests();
            return;
        }
        output.textContent = (await res.json()).error || 'Could not save. Try again later.';
    } catch (err) {
        console.error(err);
        output.textContent = 'Something went wrong. Try again later.';
    }
    button.disabled = false;
}

function buildRejectForm(requestId) {
    const form = document.createElement('form');
    const label = document.createElement('label');
    label.textContent = 'Reason for rejecting * ';
    const note = document.createElement('textarea');
    note.required = true;
    note.maxLength = 2000; // same limit as the server
    label.appendChild(note);

    const button = document.createElement('button');
    button.textContent = 'Reject';
    const output = document.createElement('p');
    output.setAttribute('role', 'status');
    form.append(label, button, output);

    form.addEventListener('submit', event => {
        event.preventDefault();
        if (!confirm('Reject this request? Its photos will be deleted permanently.')) return;
        sendDecision(requestId, 'reject', { request_review_note: note.value }, button, output);
    });
    return form;
}

// type = ADD, EDIT or DELETE. Only a new cave needs a code
function buildApproveForm(requestId, type) {
    const form = document.createElement('form');
    const code = document.createElement('input');
    if (type === 'ADD') {
        const label = document.createElement('label');
        label.textContent = 'Cave code * (can\'t be changed later) ';
        code.required = true;
        code.maxLength = 10;
        code.pattern = '[A-Za-z0-9\\-]+'; // same rule as the server, which also makes it uppercase
        code.title = '1-10 letters, digits or -';
        label.appendChild(code);
        form.appendChild(label);
    }

    const button = document.createElement('button');
    button.textContent = 'Approve';
    const output = document.createElement('p');
    output.setAttribute('role', 'status');
    form.append(button, output);

    form.addEventListener('submit', event => {
        event.preventDefault();
        const question = type === 'DELETE' ? 'Approve? The cave will be removed from the list.' : 'Approve? The change goes live right away.';
        if (!confirm(question)) return;
        sendDecision(requestId, 'approve', type === 'ADD' ? { cave_code: code.value } : {}, button, output);
    });
    return form;
}

// "Review" toggle. The details are fetched the first time it opens
function buildReview(requestId) {
    const details = document.createElement('details');
    const toggle = document.createElement('summary');
    toggle.textContent = 'Review';
    const content = document.createElement('div');
    details.append(toggle, content);

    let loaded = false;
    details.addEventListener('toggle', async () => {
        if (!details.open || loaded) return;
        loaded = true;
        content.textContent = 'Loading...';
        try {
            const res = await fetch(`/api/admin/requests/${requestId}`);
            if (res.status === 401) return window.location.href = 'login.html';
            if (!res.ok) throw new Error(`Request ${requestId}: ${res.status}`);

            const request = (await res.json()).data;
            const list = document.createElement('ul');
            for (const line of reviewLines(request)) {
                const li = document.createElement('li');
                li.textContent = line;
                list.appendChild(li);
            }
            content.replaceChildren(list);
            
            request.images.forEach((image, index) => {
                const link = document.createElement('a'); // opens the full size photo
                link.href = `/api/requests/images/${image.request_image_id}`;
                link.target = '_blank';
                const img = document.createElement('img');
                img.src = link.href;
                img.alt = `Proposed photo ${index + 1}`;
                img.height = 150;
                link.appendChild(img);
                content.appendChild(link);
            });

            if (request.request_status === 'PENDING') content.appendChild(buildApproveForm(requestId, request.request_type));
            if (request.request_status === 'PENDING') content.appendChild(buildRejectForm(requestId));

        } catch (err) {
            console.error(err);
            loaded = false; // closing and opening again retries
            content.textContent = 'Could not load this request. Close and open it to try again.';
        }
    });
    return details;
}

// One line per request. textContent only: names and reasons are typed by users
function buildRequestItem(request) {
    const li = document.createElement('li');
    const when = new Date(request.request_created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    const cave = [request.cave_code, request.cave_name].filter(Boolean).join(' - '); // ADD has no code until it is approved

    const summary = document.createElement('p');
    summary.textContent = `${request.request_type}: ${cave}, by ${request.submitted_by}, ${when}, ${request.image_count} photo(s), ${request.request_status}`;
    li.appendChild(summary);

    if (request.request_reason) {
        const reason = document.createElement('p');
        reason.textContent = `Reason: ${request.request_reason}`;
        li.appendChild(reason);
    }
    li.appendChild(buildReview(request.request_id));
    return li;
}

async function loadRequests() {
    const status = requestsStatus.value;
    requestsMessage.textContent = 'Loading...';
    requestsList.replaceChildren();
    try {
        const res = await fetch(`/api/admin/requests?status=${status}`);
        if (status !== requestsStatus.value) return; // filter changed while waiting, the newer call fills the list
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) return requestsMessage.textContent = 'Could not load the requests. Try again later.';

        const requests = (await res.json()).data;
        requestsList.replaceChildren(...requests.map(buildRequestItem));
        requestsMessage.textContent = requests.length ? '' : 'No requests here.';
    } catch (err) {
        console.error(err);
        requestsMessage.textContent = 'Something went wrong. Try again later.';
    }
}

requestsStatus.addEventListener('change', loadRequests);

loadStats();
loadRequests();