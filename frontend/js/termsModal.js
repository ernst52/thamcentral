// Terms popup, shared by every page that needs accepted terms. Pages call showTermsModal() when the API answers 403
async function showTermsModal() {
    if (document.getElementById('terms-modal')) return; // already there, e.g. two requests got a 403

    const modal = document.createElement('dialog');
    modal.id = 'terms-modal';
    modal.setAttribute('aria-labelledby', 'terms-modal-title');
    modal.setAttribute('closedby', 'none'); // Esc can't close it, the page has no data until they accept
    
    const title = document.createElement('h2');
    title.id = 'terms-modal-title';
    title.textContent = 'Terms of Use';

    const content = document.createElement('div');
    content.id = 'terms-modal-content';

    const check = document.createElement('input');
    check.type = 'checkbox';
    const label = document.createElement('label');
    label.append(check, ' I have read and accept the terms of use');

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.textContent = 'Accept';
    acceptBtn.disabled = true;

    const message = document.createElement('p');
    message.setAttribute('role', 'alert');

    modal.append(title, content, label, acceptBtn, message);
    document.body.appendChild(modal);

    acceptBtn.addEventListener('click', async () => {
        try {
            const res = await fetch('/api/terms/accept', { method: 'POST', credentials: 'include' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not accept terms');
            sessionStorage.setItem('searchText', document.getElementById('search-input')?.value || ''); // The reload empties the search box, so searchSuggest.js puts this back. Pages without a search box save ''
            window.location.reload(); // same page again, now the API lets its data through
        } catch (err) {
            message.textContent = err.message;
        }
    });

    try {
        const res = await fetch('/api/terms', { credentials: 'include' });
        if (res.status === 401 || res.status === 403) return window.location.href = 'login.html'; // not logged in or account blocked
        if (!res.ok) throw new Error('Could not load terms');

        const { terms } = (await res.json()).data;
        title.textContent = `Terms of Use v${terms.terms_version}`;
        content.textContent = terms.terms_content; // textContent, not innerHTML, so terms text can't inject scripts
        check.addEventListener('change', () => {
            acceptBtn.disabled = !check.checked; // only once the terms loaded, can't accept what you can't read
        });
    } catch (err) {
        message.textContent = err.message;
    }

    modal.showModal(); // blocks the page behind it
}