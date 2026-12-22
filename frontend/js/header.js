// Login link, or name + profile + logout, inside the page's existing nav (Day 24).
// Bare skeleton, the frontend buddy styles it. Built with textContent only (no XSS from display names).
// Goes INSIDE the page's <header>/<nav>, not a second one: page CSS styles every <header>, and map.css pins #map at the nav height
const userBox = document.createElement('div');
userBox.id = 'site-user';
const nav = document.querySelector('body > header, body > nav');
if (nav) nav.appendChild(userBox);
else document.body.prepend(userBox); // pages with no nav yet (terms, request)

function showLoggedOut() {
    const login = document.createElement('a');
    login.href = 'login.html';
    login.textContent = 'Log in';
    userBox.appendChild(login);
}

function showLoggedIn(user) {
    const name = document.createElement('span');
    name.id = 'header-name';
    name.textContent = user.user_display_name || user.user_username;

    const profile = document.createElement('a');
    profile.href = 'profile.html'; // page comes later (buddy F10), 404s until then
    profile.textContent = 'Profile';

    const logout = document.createElement('button');
    logout.type = 'button';
    logout.textContent = 'Log out';
    logout.addEventListener('click', async () => {
        try {
            await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        } finally {
            window.location.href = 'login.html'; // leave even if the request failed
        }
    });

    userBox.append(name, profile, logout);
}

async function loadHeader() {
    try {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        if (!res.ok) return showLoggedOut(); // 401 not logged in, 403 blocked. No redirect here, public pages use the header too
        const { data } = await res.json();
        showLoggedIn(data);
        // data.terms_accepted is ready for the buddy's terms modal (F3); the header doesn't act on it
    } catch (err) {
        showLoggedOut(); // network error: show the login link rather than nothing
    }
}

loadHeader();