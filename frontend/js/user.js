const username = new URLSearchParams(window.location.search).get('username');
const message = document.getElementById('user-message');

const CONTACT_TYPES = { PHONE: 'Phone', LINE: 'LINE', FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram', EMAIL: 'Email', OTHER: 'Other' }; // same labels as profile.js

// textContent only, never innerHTML: names, bios and contacts are typed by users
function setText(id, text) {
    document.getElementById(id).textContent = text;
}

// Name and picture, sent for every profile
function showBasic(profile) {
    const name = profile.user_display_name || profile.user_username;
    document.title = `${name} - ThamCentral`;
    setText('user-name', name);
    setText('user-username', profile.user_username);

    if (profile.has_avatar) {
        const avatar = document.getElementById('user-avatar');
        avatar.src = `/api/users/${encodeURIComponent(profile.user_username)}/avatar`;
        avatar.alt = `Profile picture of ${name}`;
        avatar.hidden = false;
    }
    document.getElementById('user-basic').hidden = false;
}

function showFull(profile) {
    const { total_visits, total_caves } = profile.visit_stats;
    const since = new Date(profile.user_created_at).toLocaleDateString('en-GB', { dateStyle: 'medium' });
    setText('user-role', `Role: ${profile.user_role}`);
    setText('user-since', `Member since: ${since}`);
    setText('user-stats', `Logged visits: ${total_visits}, different caves: ${total_caves}`);
    setText('user-bio', profile.user_bio || 'No bio yet.');

    if (profile.user_status) { // only sent to admins
        setText('user-status', `Account status: ${profile.user_status}`);
        document.getElementById('user-status').hidden = false;
    }

    const contacts = profile.user_contacts || [];
    const lines = contacts.length ? contacts.map(contact => `${CONTACT_TYPES[contact.type] || contact.type}: ${contact.value}`) : ['No contacts shared.'];
    for (const line of lines) {
        const li = document.createElement('li');
        li.textContent = line; // plain text, not a link: a contact value can be anything
        document.getElementById('user-contacts').appendChild(li);
    }
    document.getElementById('user-full').hidden = false;
}

async function loadUser() {
    if (!username) return message.textContent = 'No member chosen.';
    try {
        const res = await fetch(`/api/users/${encodeURIComponent(username)}`);
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return showTermsModal();
        if (res.status === 404) return message.textContent = 'Member not found.';
        if (!res.ok) return message.textContent = 'Could not load this profile. Try again later.';

        const profile = (await res.json()).data;
        showBasic(profile);
        if (profile.visit_stats) showFull(profile); // missing = the server only sent the basic part
        message.textContent = profile.user_is_public ? '' : 'This profile is private. Other members only see the name and picture.';
    } catch (err) {
        console.error(err);
        message.textContent = 'Something went wrong. Try again later.';
    }
}

loadUser(); 