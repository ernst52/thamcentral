// Login link, or name + profile + logout, inside the page's existing nav.
// Bare skeleton, the frontend buddy styles it. Built with textContent only (no XSS from display names).
// Goes INSIDE the page's <header>/<nav>, not a second one: page CSS styles every <header>, and map.css pins #map at the nav height
const userBox = document.createElement('div');
userBox.id = 'site-user';
const nav = document.querySelector('body > header, body > nav') || buildNav();
nav.appendChild(userBox);

// Pages with no nav of their own (cavepage, request, terms, trip) get the same one as the homepage
function buildNav() {
    const newNav = document.createElement('nav');

    const logo = document.createElement('a');
    logo.href = 'homepage.html';
    logo.textContent = 'ThamCentral';

    const links = document.createElement('div');
    for (const [href, text] of [['map.html', 'Map'], ['trip.html', 'Trip Planner']]) {
        const link = document.createElement('a');
        link.href = href;
        link.textContent = text;
        links.appendChild(link);
    }

    newNav.append(logo, links);
    document.body.prepend(newNav);
    return newNav;
}

function showLoggedOut() {
    const login = document.createElement('a');
    login.href = 'login.html';
    login.textContent = 'Log in';

    const activate = document.createElement('a');
    activate.href = 'activate.html';
    activate.textContent = 'Activate account';

    userBox.append(login, activate);
}

function showLoggedIn(user) {
    const name = document.createElement('span');
    name.id = 'header-name';
    name.textContent = user.user_display_name || user.user_username;

    const profile = document.createElement('a');
    profile.href = 'profile.html';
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
    
    if (user.user_role === 'ADMIN') { // only hides the link, the server blocks non-admins itself
        const dashboard = document.createElement('a');
        dashboard.href = 'admin.html';
        dashboard.textContent = 'Dashboard';
        profile.before(dashboard);
    }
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