const form = document.getElementById('profile-form');
const message = document.getElementById('profile-message');
const avatarImg = document.getElementById('avatar-img');
const avatarDeleteBtn = document.getElementById('avatar-delete-btn');

let username = null; // set once the profile has loaded, the avatar URL needs it

function showMessage(text) {
    message.textContent = text; // textContent: API error messages are shown as plain text
}

function showAvatar(hasAvatar) {
    avatarImg.hidden = !hasAvatar;
    avatarDeleteBtn.hidden = !hasAvatar;
    if (hasAvatar) {
        avatarImg.src = `/api/users/${encodeURIComponent(username)}/avatar?v=${Date.now()}`; // ?v= makes the browser fetch a replaced picture instead of reusing the old one
    }
}

// profile = the answer of GET or PATCH /api/users/me, both have the same shape
function showProfile(profile) {
    username = profile.user_username;
    document.getElementById('profile-username').textContent = username;

    showVisitStats(profile.visit_stats);

    form.elements.user_display_name.value = profile.user_display_name || '';
    form.elements.user_bio.value = profile.user_bio || '';
    form.elements.user_is_public.checked = profile.user_is_public;
    showContacts(profile.user_contacts || []);
}

// CONTACTS
const MAX_CONTACTS = 10; // same limit as the server
const CONTACT_TYPES = { PHONE: 'Phone', LINE: 'LINE', FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram', EMAIL: 'Email', OTHER: 'Other' }; // same types as the server
const contactList = document.getElementById('contact-list');
const addContactBtn = document.getElementById('add-contact-btn');

function updateAddContactBtn() {
    addContactBtn.disabled = contactList.children.length >= MAX_CONTACTS;
}

function addContactRow(contact = { type: 'PHONE', value: '' }) {
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Contact type'); // no visible label
    for (const [type, label] of Object.entries(CONTACT_TYPES)) {
        select.add(new Option(label, type));
    }
    select.value = contact.type;

    const input = document.createElement('input');
    input.maxLength = 200;
    input.setAttribute('aria-label', 'Contact details');
    input.value = contact.value;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button'; // a plain <button> would submit the form
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
        li.remove();
        updateAddContactBtn();
        addContactBtn.focus(); // the focused button is gone, so keyboard users need a new place
    });

    const li = document.createElement('li');
    li.append(select, input, removeBtn);
    contactList.appendChild(li);
    updateAddContactBtn();
    return select;
}

function showContacts(contacts) {
    contactList.replaceChildren(); // clear the old rows first
    updateAddContactBtn();
    for (const contact of contacts) addContactRow(contact);
}

function readContacts() {
    return [...contactList.children]
        .map(li => ({
            type: li.querySelector('select').value,
            value: li.querySelector('input').value.trim()
        }))
        .filter(contact => contact.value); // empty rows are skipped
}

addContactBtn.addEventListener('click', () => addContactRow().focus()); // ready to choose a type


// SAVE
const saveBtn = document.getElementById('profile-save-btn');

form.addEventListener('submit', async (e) => {
    e.preventDefault(); // no page reload, and nothing typed ends up in the URL

    const fields = {
        user_display_name: form.elements.user_display_name.value,
        user_bio: form.elements.user_bio.value,
        user_is_public: form.elements.user_is_public.checked,
        user_contacts: readContacts() // always the full list, the server replaces the old one
    };

    saveBtn.disabled = true; // no double requests from a double click
    showMessage('Saving...');
    try {
        const res = await fetch('/api/users/me', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields)
        });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return showTermsModal(); // new terms were published while the page was open

        const data = await res.json();
        if (!res.ok) return showMessage(data.error || 'Your profile could not be saved.');

        showProfile(data.data); // the saved version, with extra spaces trimmed
        const headerName = document.getElementById('header-name');
        if (headerName) headerName.textContent = data.data.user_display_name; // header.js only reads the name on page load
        showMessage('Profile saved.');
    } catch (err) {
        console.error(err);
        showMessage('Something went wrong. Try again later.');
    } finally {
        saveBtn.disabled = false;
    }
});

// AVATAR
const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2 MB, same limit as the server
const avatarInput = document.getElementById('avatar-input');
const avatarMessage = document.getElementById('avatar-message');

// Upload and remove differ only in the request (options) and the text shown afterwards
async function changeAvatar(options, doneText) {
    avatarInput.disabled = true; // one change at a time
    avatarDeleteBtn.disabled = true;
    avatarMessage.textContent = 'Saving picture...';
    try {
        const res = await fetch('/api/users/me/avatar', options);
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) {
            avatarMessage.textContent = '';
            return showTermsModal(); // new terms were published while the page was open
        }

        const data = await res.json();
        if (!res.ok) return avatarMessage.textContent = data.error || 'The picture could not be saved.';

        showAvatar(data.data.has_avatar);
        avatarMessage.textContent = doneText;
    } catch (err) {
        console.error(err);
        avatarMessage.textContent = 'Something went wrong. Try again later.';
    } finally {
        avatarInput.disabled = false;
        avatarDeleteBtn.disabled = false;
    }
}

avatarInput.addEventListener('change', async () => {
    const file = avatarInput.files[0];
    if (!file) return; // the file window was cancelled

    if (file.size > MAX_AVATAR_SIZE) {
        avatarMessage.textContent = 'The picture is too big. The limit is 2 MB.';
    } else {
        const body = new FormData(); // no Content-Type header, the browser sets it for files
        body.append('avatar', file);
        await changeAvatar({ method: 'POST', body }, 'Picture saved.');
    }
    avatarInput.value = ''; // so choosing the same file again still counts as a change
});

avatarDeleteBtn.addEventListener('click', () => {
    if (!confirm('Remove your profile picture?')) return;
    changeAvatar({ method: 'DELETE' }, 'Picture removed.');
});

// FAVORITES
function buildCaveLink(cave) {
    const link = document.createElement('a');
    link.href = `cavepage.html?code=${encodeURIComponent(cave.cave_code)}`;
    link.textContent = `${cave.cave_code} - ${cave.cave_name}`; // textContent: cave names come from users
    return link;
}

// No 401/403 handling here: initPage runs at the same time and already sends the user to login or the terms
async function loadFavorites() {
    const favoritesMessage = document.getElementById('favorites-message');
    try {
        const res = await fetch('/api/users/me/favorites');
        if (!res.ok) return favoritesMessage.textContent = 'Could not load your favorites.';

        const favorites = (await res.json()).data; // newest first
        favoritesMessage.textContent = favorites.length ? '' : 'No favorite caves yet.';
        for (const cave of favorites) {
            const li = document.createElement('li');
            li.append(buildCaveLink(cave));
            if (cave.cave_province) li.append(`, ${cave.cave_province}`);
            document.getElementById('favorites-list').appendChild(li);
        }
    } catch (err) {
        console.error(err);
        favoritesMessage.textContent = 'Could not load your favorites.';
    }
}

// VISITS
const visitsMessage = document.getElementById('visits-message');
visitsMessage.tabIndex = -1; // lets the script move the focus here after a delete

function showVisitStats({ total_visits, total_caves }) {
    document.getElementById('profile-stats').textContent = `Logged visits: ${total_visits}, different caves: ${total_caves}`;
}

function buildVisitRow(visit) {
    const li = document.createElement('li');
    const date = new Date(visit.visit_date).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }); // UTC: a date without a time must not shift to another day
    const cave = visit.cave_is_deleted ? `${visit.cave_code} - ${visit.cave_name} (no longer listed)` : buildCaveLink(visit); // a deleted cave has no page to link to
    li.append(`${date}: `, cave);

    if (visit.visit_note) {
        const note = document.createElement('p');
        note.textContent = visit.visit_note;
        li.append(note);
    }

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.textContent = 'Delete visit';
    deleteBtn.setAttribute('aria-label', `Delete visit to ${visit.cave_name} on ${date}`); // every row has the same button text
    deleteBtn.addEventListener('click', () => deleteVisit(visit.visit_id, li, deleteBtn));
    li.append(' ', deleteBtn);
    return li;
}

async function deleteVisit(visitId, li, deleteBtn) {
    if (!confirm('Delete this visit? This cannot be undone.')) return;

    deleteBtn.disabled = true; // no double click
    try {
        const res = await fetch(`/api/users/me/visits/${visitId}`, { method: 'DELETE' });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return showTermsModal(); // new terms were published while the page was open
        if (!res.ok) {
            const data = await res.json();
            return visitsMessage.textContent = data.error || 'The visit could not be deleted.';
        }

        li.remove();
        await loadVisits('Visit deleted.');
        visitsMessage.focus(); // the focused button is gone, so keyboard users need a new place
    } catch (err) {
        console.error(err);
        visitsMessage.textContent = 'Something went wrong. Try again later.';
    } finally {
        deleteBtn.disabled = false;
    }
}

// No 401/403 handling here, same reason as loadFavorites
async function loadVisits(doneText = '') {
    try {
        const res = await fetch('/api/users/me/visits');
        if (!res.ok) return visitsMessage.textContent = 'Could not load your visits.';

        const visits = (await res.json()).data; // newest trip first
        document.getElementById('visits-list').replaceChildren(...visits.map(buildVisitRow));
        visitsMessage.textContent = visits.length ? doneText : 'No visits logged yet.';
        showVisitStats({ total_visits: visits.length, total_caves: new Set(visits.map(visit => visit.cave_code)).size }); // the list holds every visit, so the totals can be counted here
    } catch (err) {
        console.error(err);
        visitsMessage.textContent = 'Could not load your visits.';
    }
}

async function initPage() {
    try {
        const res = await fetch('/api/users/me');
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return showTermsModal();
        if (!res.ok) return showMessage('Could not load your profile. Try again later.');

        const profile = (await res.json()).data;
        showProfile(profile);
        showAvatar(profile.has_avatar);
        saveBtn.disabled = false; // only now, the fields hold the real profile
    } catch (err) {
        console.error(err);
        showMessage('Something went wrong. Try again later.');
    }
}

initPage();
loadFavorites();
loadVisits();