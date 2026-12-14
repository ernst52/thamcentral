const form = document.getElementById('reset-form');
const codeInput = document.getElementById('code');
const usernameInput = document.getElementById('username');
const message = document.getElementById('reset-message');

// Prefill from link: reset.html?username=jeb&code=abc123
const params = new URLSearchParams(window.location.search);
if (params.get('username')) usernameInput.value = params.get('username');
if (params.get('code')) codeInput.value = params.get('code');

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    message.textContent = '';

    const password = document.getElementById('password').value;
    const confirm = document.getElementById('confirm').value;
    if (password !== confirm) {
        message.textContent = 'Passwords do not match';
        return;
    }

    try {
        const res = await fetch('/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ username: usernameInput.value.trim(), code: codeInput.value.trim(), password })
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Password reset failed');

        message.textContent = 'Password changed! Redirecting to login...';
        setTimeout(() => window.location.href = 'login.html', 2000);
    } catch (err) {
        message.textContent = err.message;
    }
});