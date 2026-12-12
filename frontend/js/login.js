const form = document.getElementById('login-form');
const errorText = document.getElementById('login-error');

form.addEventListener('submit', async (e) => {
    e.preventDefault(); // stop the page from reloading on submit
    errorText.textContent = '';

    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include', // needed later when frontend (Vercel) and backend are on different domains
            body: JSON.stringify({
                username: document.getElementById('username').value,
                password: document.getElementById('password').value
            })
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Login failed');

        window.location.href = 'map.html'; // cookie is set, go to map
    } catch (err) {
        errorText.textContent = err.message;
    }
});