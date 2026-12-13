const params = new URLSearchParams(window.location.search);
const code = params.get('code');

// get elements
const caveTitle = document.getElementById('cave-title');
const local = document.getElementById('local');
const caveDescription = document.getElementById('cave-description');
const caveDirections = document.getElementById('cave-directions');
const caveHistory = document.getElementById('cave-history');

async function loadCave() {
    try {
        const res = await fetch(`/api/cave/${code}`);
        if (res.status === 401) return window.location.href = 'login.html'; // not logged in
        if (res.status === 403) return window.location.href = 'terms.html'; // terms not accepted (blocked accounts get bounced to login from there)
        if (!res.ok) throw new Error('Cave not found');
        const data = await res.json();
        const cave = data.data;

        // update elements
        caveTitle.textContent = `${cave.cave_code} - ${cave.cave_name}`;
        local.textContent = cave.cave_locality;
        caveDescription.textContent = cave.cave_description;
        caveDirections.textContent = cave.cave_position;
        caveHistory.textContent = cave.cave_history;

    } catch (err) {
        console.error(err);
    }
}

loadCave();