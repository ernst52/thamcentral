// Search suggestions under the search box, shared by the map and the homepage
const suggestionList = document.getElementById('search-suggestions');

function hideSuggestions() {
    suggestionList.replaceChildren();
    suggestionList.hidden = true;
}

// One row: photo, name, code, province, length, depth. A button, so Tab and Enter work too
function buildSuggestion(cave) {
    const img = document.createElement('img');
    img.alt = ''; // decoration only, the cave name is right next to it
    img.addEventListener('error', () => {
        img.src = '/images/default-cave.svg';
    }, { once: true }); // once: no endless loop if the default image fails too
    img.src = cave.thumbnail_image_id
        ? `/api/cave/images/${cave.thumbnail_image_id}`
        : '/images/default-cave.svg';

    const text = document.createElement('span');
    text.textContent = [ // textContent: cave names come from contributors, never treat them as HTML
        `${cave.cave_name || 'Unnamed cave'} (${cave.cave_code})`,
        cave.cave_province,
        cave.cave_length > 0 && `Length: ${cave.cave_length}m`, // 0 or null = unknown, so leave it out
        cave.cave_depth > 0 && `Depth: ${cave.cave_depth}m`
    ].filter(Boolean).join(' - ');

    const button = document.createElement('button');
    button.type = 'button';
    button.append(img, text);
    button.addEventListener('click', () => {
        clearTimeout(suggestTimer); // or the list could pop open again after the pick
        hideSuggestions();
        goToCave(cave); // each page has its own: the map zooms to the pin
    });

    const li = document.createElement('li');
    li.appendChild(button);
    return li;
}

function showSuggestions(caves) {
    suggestionList.replaceChildren(...caves.map(buildSuggestion)); // replaces the old results
    suggestionList.hidden = caves.length === 0; // nothing found = no empty box
}

const suggestInput = document.getElementById('search-input');
let suggestTimer; // not "searchTimer": map.js already uses that name, and two would crash the page

async function loadSuggestions(q) {
    try {
        const res = await fetch(`/api/cave/suggest?q=${encodeURIComponent(q)}`);
        if (res.status === 403) return showTermsModal(); // terms not accepted (blocked accounts get bounced to login from there)
        if (!res.ok) return hideSuggestions(); // also when logged out (401): the homepage is public, so typing must not throw visitors to login
        const caves = (await res.json()).data;

        // A slow answer to older text must not replace the list for what is typed now
        if (suggestInput.value.trim() === q) showSuggestions(caves);
    } catch (err) {
        console.error(err);
        hideSuggestions();
    }
}

suggestInput.addEventListener('input', () => {
    clearTimeout(suggestTimer);

    const q = suggestInput.value.trim();
    if (q.length < 2) return hideSuggestions(); // the API returns nothing for 1 letter
    suggestTimer = setTimeout(() => loadSuggestions(q), 300); // wait until typing stops
});

// Close the list when the user clicks or tabs to something outside the search box
function closeIfOutside(e) {
    if (!suggestionList.parentElement.contains(e.target)) {
        clearTimeout(suggestTimer); // or it could open again right after closing
        hideSuggestions();
    }
}
document.addEventListener('click', closeIfOutside);
document.addEventListener('focusin', closeIfOutside); // Tab key

document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || suggestionList.hidden) return;
    hideSuggestions();
    suggestInput.focus(); // back to typing, the focused row may just have been removed
});

// Clicking the search box again brings the list back for the text that is still there
suggestInput.addEventListener('click', () => {
    const q = suggestInput.value.trim();
    if (suggestionList.hidden && q.length >= 2) loadSuggestions(q);
});

// Accepting the terms reloads the page. Put back what was typed before, once
const savedSearch = sessionStorage.getItem('searchText');
sessionStorage.removeItem('searchText');
if (savedSearch) {
    document.addEventListener('DOMContentLoaded', () => { // wait, so map.js is listening too
        suggestInput.value = savedSearch;
        suggestInput.focus();
        suggestInput.dispatchEvent(new Event('input')); // same as typing it, so the list opens again
    });
}