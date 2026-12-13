const versionText = document.getElementById('terms-version');
const content = document.getElementById('terms-content');
const check = document.getElementById('terms-check');
const acceptBtn = document.getElementById('accept-btn');
const message = document.getElementById('terms-message');

check.addEventListener('change', () => {
    acceptBtn.disabled = !check.checked; // can't accept without ticking the box
});

async function loadTerms() {
    try {
        const res = await fetch('/api/terms', { credentials: 'include' });
        if (res.status === 401 || res.status === 403) return window.location.href = 'login.html'; // not logged in or account blocked
        if (!res.ok) throw new Error('Could not load terms');

        const { terms, accepted } = (await res.json()).data;
        if (accepted) return window.location.href = 'map.html'; // nothing to do here

        versionText.textContent = `v${terms.terms_version}`;
        content.textContent = terms.terms_content; // textContent, not innerHTML, so terms text can't inject scripts
    } catch (err) {
        message.textContent = err.message;
    }
}

acceptBtn.addEventListener('click', async () => {
    try {
        const res = await fetch('/api/terms/accept', { method: 'POST', credentials: 'include' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not accept terms');

        window.location.href = 'map.html';
    } catch (err) {
        message.textContent = err.message;
    }
});

loadTerms();