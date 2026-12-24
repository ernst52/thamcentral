const form = document.getElementById('trip-form');
const message = document.getElementById('trip-message');
const submitBtn = document.getElementById('trip-submit-btn');
const memberList = document.getElementById('member-list');

let selectedCave = null; // { cave_code, cave_name }, set when a cave from the system is picked

function showMessage(text) {
    message.textContent = text; // textContent: API error messages are shown as plain text
}

// 'system' or 'manual', whichever radio is on
function getCaveSource() {
    return form.elements.cave_source.value;
}

// Show only the chosen cave part. "required" moves with it: a hidden required input would block the form without saying why
function updateCaveSource() {
    const isManual = getCaveSource() === 'manual';
    document.getElementById('cave-system').hidden = isManual;
    document.getElementById('cave-manual').hidden = !isManual;
    form.elements.cave_name.required = isManual;
    form.elements.cave_location.required = isManual;
}

// The body POST /api/trips/pdf expects. Sends cave_code OR cave_name + cave_location, never both
function buildTrip() {
    const f = form.elements;
    const text = name => f[name].value.trim();

    const trip = {
        leader: { name: text('leader_name'), phone: text('leader_phone') },
        members: [...memberList.querySelectorAll('input')].map(input => input.value.trim()).filter(Boolean), // empty rows are skipped
        entry_at: f.entry_at.value, // datetime-local gives 2026-12-31T09:00, the same format the API wants
        exit_at: f.exit_at.value,
        callout_at: f.callout_at.value,
        meeting_point: text('meeting_point'),
        emergency_contact: { name: text('contact_name'), phone: text('contact_phone') }
    };

    if (getCaveSource() === 'manual') {
        trip.cave_name = text('cave_name');
        trip.cave_location = text('cave_location');
    } else {
        trip.cave_code = selectedCave.cave_code;
    }
    return trip;
}

// Save the PDF through a temporary link. It only exists in this tab, nothing goes back to the server
function downloadPdf(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // free the memory, after the download has started
}


// CAVE SEARCH
const caveSearch = document.getElementById('cave-search');
const suggestionList = document.getElementById('cave-suggestions');
let searchTimer;

// cave = { cave_code, cave_name }, or null for "nothing picked"
function selectCave(cave) {
    selectedCave = cave;
    document.getElementById('cave-selected').textContent = cave
        ? `${cave.cave_name || 'Unnamed cave'} (${cave.cave_code})`
        : 'none';
}

function hideSuggestions() {
    suggestionList.replaceChildren();
    suggestionList.hidden = true;
}

// One button per cave, so the list also works with Tab and Enter
function showSuggestions(caves) {
    hideSuggestions(); // clear the old results first

    for (const cave of caves) {
        const button = document.createElement('button');
        button.type = 'button'; // a plain <button> would submit the form
        button.textContent = [`${cave.cave_name || 'Unnamed cave'} (${cave.cave_code})`, cave.cave_province].filter(Boolean).join(' - ');
        button.addEventListener('click', () => {
            selectCave(cave);
            caveSearch.value = cave.cave_name || cave.cave_code;
            hideSuggestions();
            showMessage('');
        });

        const li = document.createElement('li');
        li.appendChild(button);
        suggestionList.appendChild(li);
    }

    if (caves.length === 0) {
        const li = document.createElement('li');
        li.textContent = 'No cave found. If it is not in ThamCentral, choose the other option above.';
        suggestionList.appendChild(li);
    }
    suggestionList.hidden = false;
}

async function searchCaves(q) {
    try {
        const res = await fetch(`/api/cave/suggest?q=${encodeURIComponent(q)}`);
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) return showMessage('Cave search failed. Try again later.');
        const caves = (await res.json()).data;

        // A slow answer to older text must not replace the list for what is typed now
        if (caveSearch.value.trim() === q && !selectedCave) showSuggestions(caves);
    } catch (err) {
        console.error(err);
        showMessage('Cave search failed. Try again later.');
    }
}

caveSearch.addEventListener('input', () => {
    selectCave(null); // the text changed, so the old pick no longer counts. Otherwise the PDF could be for the wrong cave
    hideSuggestions();
    clearTimeout(searchTimer);

    const q = caveSearch.value.trim();
    if (q.length < 2) return; // the API returns nothing for 1 letter
    searchTimer = setTimeout(() => searchCaves(q), 300); // wait until typing stops, same as the map
});

caveSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault(); // Enter here means "search", not "create the PDF"
});


// trip.html?code=TT0001: opened from a cave page, so that cave is already picked
async function preselectCave() {
    const code = new URLSearchParams(window.location.search).get('code');
    if (!code) return; // opened without a cave, the user searches for one

    const res = await fetch(`/api/cave/${encodeURIComponent(code)}`);
    if (!res.ok) return showMessage('That cave was not found. Search for one instead.');
    const cave = (await res.json()).data;

    form.elements.cave_source.value = 'system'; // the browser may remember "manual" from before a refresh
    updateCaveSource();
    selectCave(cave);
    caveSearch.value = cave.cave_name || cave.cave_code;
    document.getElementById('back-link').href = `cavepage.html?code=${encodeURIComponent(cave.cave_code)}`; // back to where they came from
}

// MEMBER ROWS
const MAX_MEMBERS = 30; // same limit as the server
const addMemberBtn = document.getElementById('add-member-btn');

function updateAddMemberBtn() {
    addMemberBtn.disabled = memberList.children.length >= MAX_MEMBERS;
}

function addMemberRow() {
    if (memberList.children.length >= MAX_MEMBERS) return; // Enter can get here too, not only the button

    const input = document.createElement('input');
    input.maxLength = 100;
    input.setAttribute('aria-label', 'Member name'); // the input has no visible label
    input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault(); // Enter = next member, not "create the PDF"
        addMemberRow();
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
        li.remove();
        updateAddMemberBtn();
    });

    const li = document.createElement('li');
    li.append(input, removeBtn);
    memberList.appendChild(li);
    updateAddMemberBtn();
    input.focus(); // ready to type
}

addMemberBtn.addEventListener('click', addMemberRow);

form.addEventListener('submit', async (e) => {
    e.preventDefault(); // no page reload, and nothing typed ends up in the URL

    if (getCaveSource() === 'system' && !selectedCave) {
        return showMessage('Choose a cave from the search list first.');
    }

    const trip = buildTrip();
    submitBtn.disabled = true; // no double requests from a double click
    showMessage('Creating PDF...');
    try {
        const res = await fetch('/api/trips/pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(trip)
        });
        if (res.status === 401) return window.location.href = 'login.html';
        if (res.status === 403) return showTermsModal(); // new terms were published while the form was open
        if (!res.ok) { // errors come as JSON, only a success is a PDF
            const data = await res.json();
            return showMessage(data.error || 'The PDF could not be created.');
        }

        downloadPdf(await res.blob(), `trip-summary-${trip.entry_at.slice(0, 10)}.pdf`);
        showMessage('PDF created. Check it, then give it to someone who is not on the trip.');
    } catch (err) {
        console.error(err);
        showMessage('Something went wrong. Try again later.');
    } finally {
        submitBtn.disabled = false;
    }
});

for (const radio of form.elements.cave_source) radio.addEventListener('change', updateCaveSource);

async function initPage() {
    updateCaveSource(); // the browser may remember the last choice after a refresh

    try {
        const res = await fetch('/api/auth/me');
        if (res.status === 401) return window.location.href = 'login.html';
        if (!res.ok) return showMessage('Could not check your account. Try again later.');

        const user = (await res.json()).data;
        if (!user.terms_accepted) return showTermsModal(); // now, not after filling in the whole form

        // Usually the leader makes the PDF. Only a suggestion, it can be changed
        if (!form.elements.leader_name.value) form.elements.leader_name.value = user.user_display_name || '';

        await preselectCave();
    } catch (err) {
        console.error(err);
        showMessage('Something went wrong. Try again later.');
    }
}

initPage();