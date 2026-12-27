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

// USERS
const usersMessage = document.getElementById('users-message');
const usersList = document.getElementById('users-list');

// Changes one user. action = 'status' or 'role'. output = where an error is shown
async function sendUserChange(userId, action, body, button, output) {
    button.disabled = true; // no double click
    output.textContent = 'Saving...';
    try {
        const res = await fetch(`/api/admin/users/${userId}/${action}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.ok) {
            loadStats(); // the numbers changed too
            loadUsers();
            return;
        }
        output.textContent = (await res.json()).error || 'Could not save. Try again later.';
    } catch (err) {
        console.error(err);
        output.textContent = 'Something went wrong. Try again later.';
    }
    button.disabled = false;
}

// For codes: shows the result under the user and does NOT reload the list, that would wipe the code.
// doneText = function that turns the server's data into the text to show
async function sendCodeAction(userId, method, action, button, output, doneText) {
    button.disabled = true; // no double click
    output.textContent = 'Saving...';
    try {
        const res = await fetch(`/api/admin/users/${userId}/${action}`, { method });
        if (res.status === 401) return window.location.href = 'login.html';

        const answer = await res.json();
        output.textContent = res.ok ? doneText(answer.data) : answer.error || 'Could not save. Try again later.';
    } catch (err) {
        console.error(err);
        output.textContent = 'Something went wrong. Try again later.';
    }
    button.disabled = false;
}

function buildUserActions(user) {
    const actions = document.createElement('div');
    const output = document.createElement('p');
    output.setAttribute('role', 'status');

    function addStatusButton(text, status, question) {
        const button = document.createElement('button');
        button.textContent = text;
        button.addEventListener('click', () => {
            if (!confirm(question)) return;
            sendUserChange(user.user_id, 'status', { status }, button, output);
        });
        actions.appendChild(button);
    }

    const name = user.user_username;
    if (user.user_status === 'ACTIVE') addStatusButton('Suspend', 'SUSPENDED', `Suspend ${name}? They can't use the site until you reactivate them.`);
    if (user.user_status === 'SUSPENDED') addStatusButton('Reactivate', 'ACTIVE', `Reactivate ${name}?`);
    addStatusButton('Revoke account', 'REVOKED', `Revoke ${name} permanently? This can't be undone.`);

    const roleLabel = document.createElement('label');
    roleLabel.textContent = ' Role ';
    const roleSelect = document.createElement('select');
    for (const role of ['MEMBER', 'CONTRIBUTOR', 'ADMIN']) { // same list as the server
        roleSelect.add(new Option(role, role, false, role === user.user_role));
    }
    roleLabel.appendChild(roleSelect);

    const roleButton = document.createElement('button');
    roleButton.textContent = 'Change role';
    roleButton.addEventListener('click', () => {
        const role = roleSelect.value;
        if (role === user.user_role) return output.textContent = `${name} is already ${role}.`;
        if (!confirm(`Change ${name} from ${user.user_role} to ${role}?`)) return;
        sendUserChange(user.user_id, 'role', { role }, roleButton, output);
    });
    actions.append(roleLabel, roleButton);

    if (user.user_status === 'ACTIVE') { // pending users still have their invite code
        const resetButton = document.createElement('button');
        resetButton.textContent = 'Create reset code';
        resetButton.addEventListener('click', () => {
            if (!confirm(`Create a password reset code for ${name}? Their older unused codes stop working.`)) return;
            sendCodeAction(user.user_id, 'POST', 'reset-code', resetButton, output,
                data => codeText('reset.html', data.username, data.resetCode, data.expiresAt));
        });
        actions.appendChild(resetButton);
    }

    const codesButton = document.createElement('button');
    codesButton.textContent = 'Revoke unused codes';
    codesButton.addEventListener('click', () => {
        const question = user.user_status === 'PENDING'
            ? `Revoke the invite code of ${name}? They can't activate this account anymore, and it can't get a new invite code.`
            : `Revoke all unused codes of ${name}?`;
        if (!confirm(question)) return;
        sendCodeAction(user.user_id, 'PATCH', 'codes/revoke', codesButton, output,
            data => `Revoked ${data.revoked.length} code(s) of ${data.username}.`);
    });
    actions.appendChild(codesButton);

    actions.appendChild(output);
    return actions;
}

// One line per user. textContent only: display names are typed by users
function buildUserItem(user) {
    const li = document.createElement('li');
    const joined = new Date(user.user_created_at).toLocaleDateString('en-GB', { dateStyle: 'medium' });
    const name = user.user_display_name ? `${user.user_username} (${user.user_display_name})` : user.user_username;

    const summary = document.createElement('p');
    summary.textContent = `${name}, ${user.user_role}, ${user.user_status}, created ${joined}`;
    li.appendChild(summary);
    if (user.user_status !== 'REVOKED') li.appendChild(buildUserActions(user)); // revoked is permanent
    return li;
}

async function loadUsers() {
    usersMessage.textContent = 'Loading...';
    try {
        const res = await fetch('/api/admin/users');
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) return usersMessage.textContent = 'Could not load the users. Try again later.';

        const users = (await res.json()).data;
        usersList.replaceChildren(...users.map(buildUserItem));
        usersMessage.textContent = '';
    } catch (err) {
        console.error(err);
        usersMessage.textContent = 'Something went wrong. Try again later.';
    }
}

// The server sends a code only once, so the text has everything the admin must pass on.
// page = activate.html or reset.html, both fill in their form from the link
function codeText(page, username, code, expiresAt) {
    const link = new URL(page, window.location.href);
    link.search = new URLSearchParams({ username, code });
    const until = new Date(expiresAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    return `Code for ${username}: ${code} (valid until ${until}). Copy it now, it is not shown again. Link: ${link}`;
}

const inviteForm = document.getElementById('invite-form');
const inviteButton = document.getElementById('invite-btn');
const inviteMessage = document.getElementById('invite-message');

inviteForm.addEventListener('submit', async event => {
    event.preventDefault();
    inviteButton.disabled = true; // no double click
    inviteMessage.textContent = 'Saving...';
    try {
        const res = await fetch('/api/admin/invites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: document.getElementById('invite-username').value.trim(), // activate.html trims it too
                displayName: document.getElementById('invite-display-name').value.trim() || undefined, // empty = not sent
                role: document.getElementById('invite-role').value
            })
        });
        if (res.status === 401) return window.location.href = 'login.html';

        const answer = await res.json();
        if (res.ok) {
            const { user, inviteCode, expiresAt } = answer.data;
            inviteMessage.textContent = codeText('activate.html', user.user_username, inviteCode, expiresAt);
            inviteForm.reset();
            loadStats(); // one more pending user
            loadUsers();
        } else {
            inviteMessage.textContent = answer.error || 'Could not create the invite. Try again later.';
        }
    } catch (err) {
        console.error(err);
        inviteMessage.textContent = 'Something went wrong. Try again later.';
    }
    inviteButton.disabled = false;
});

// CAVES
const cavesMessage = document.getElementById('caves-message');
const cavesList = document.getElementById('caves-list');
const cavesPage = document.getElementById('caves-page');
const cavesPrev = document.getElementById('caves-prev');
const cavesNext = document.getElementById('caves-next');

// What the list shows now. Replaced by a new object on every search or page change
let cavesQuery = { status: 'LIVE', search: '', currentPage: 1 };

// Restore button for a deleted cave, with a line under it for errors
function buildRestore(cave) {
    const box = document.createElement('div');
    const button = document.createElement('button');
    button.textContent = 'Restore';
    const output = document.createElement('p');
    output.setAttribute('role', 'status');
    box.append(button, output);

    button.addEventListener('click', async () => {
        if (!confirm(`Restore ${cave.cave_code}? It shows on the map again right away.`)) return;
        button.disabled = true; // no double click
        output.textContent = 'Saving...';
        try {
            const res = await fetch(`/api/admin/caves/${encodeURIComponent(cave.cave_code)}/restore`, { method: 'PATCH' });
            if (res.status === 401) return window.location.href = 'login.html';
            if (res.ok) {
                loadStats(); // the numbers changed too
                cavesQuery = { ...cavesQuery, currentPage: 1 }; // same search, but the last page may be gone now
                loadCaves();
                return;
            }
            output.textContent = (await res.json()).error || 'Could not restore. Try again later.';
        } catch (err) {
            console.error(err);
            output.textContent = 'Something went wrong. Try again later.';
        }
        button.disabled = false;
    });
    return box;
}

// One line per cave. textContent only: cave names come from contributors
function buildCaveItem(cave) {
    const li = document.createElement('li');
    const name = `${cave.cave_code} - ${cave.cave_name || 'Unnamed cave'}`;
    const province = cave.cave_province ? `, ${cave.cave_province}` : '';

    if (cave.cave_deleted_at) { // no link: the cave page can't open a deleted cave
        const deleted = new Date(cave.cave_deleted_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
        li.textContent = `${name}${province}, deleted ${deleted}`;
        li.appendChild(buildRestore(cave));
    } else {
        const link = document.createElement('a'); // edit and delete are on the cave page
        link.href = `cavepage.html?code=${encodeURIComponent(cave.cave_code)}`;
        link.textContent = name;
        li.append(link, province);
    }
    return li;
}

async function loadCaves() {
    const query = cavesQuery;
    cavesMessage.textContent = 'Loading...';
    cavesPrev.disabled = cavesNext.disabled = true; // no paging while waiting
    try {
        const res = await fetch(`/api/admin/caves?${new URLSearchParams(query)}`);
        if (query !== cavesQuery) return; // searched again while waiting, the newer call fills the list
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) return cavesMessage.textContent = 'Could not load the caves. Try again later.';

        const { data: caves, page, totalCaves, totalPages } = await res.json();
        cavesList.replaceChildren(...caves.map(buildCaveItem));
        cavesMessage.textContent = totalCaves ? `${totalCaves} cave(s)` : 'No caves found.';
        cavesPage.textContent = totalPages ? `Page ${page} of ${totalPages}` : '';
        cavesPrev.disabled = page <= 1;
        cavesNext.disabled = page >= totalPages;
    } catch (err) {
        console.error(err);
        cavesMessage.textContent = 'Something went wrong. Try again later.';
    }
}

const cavesSearch = document.getElementById('caves-search');
const cavesStatus = document.getElementById('caves-status');

// A new search or filter always starts at page 1
function searchCaves() {
    cavesQuery = { status: cavesStatus.value, search: cavesSearch.value.trim(), currentPage: 1 };
    loadCaves();
}

// Keeps the search that is on screen, even if other text was typed since. step = 1 or -1
function changeCavesPage(step) {
    cavesQuery = { ...cavesQuery, currentPage: cavesQuery.currentPage + step };
    loadCaves();
}

document.getElementById('caves-form').addEventListener('submit', event => {
    event.preventDefault();
    searchCaves();
});
cavesStatus.addEventListener('change', searchCaves);
cavesPrev.addEventListener('click', () => changeCavesPage(-1));
cavesNext.addEventListener('click', () => changeCavesPage(1));

loadStats();
loadRequests();
loadUsers();
searchCaves(); // not loadCaves: Firefox can keep the old filter after a reload, so read the form