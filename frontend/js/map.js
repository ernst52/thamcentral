// Map initial setup
const map = L.map("map").setView([18.79, 98.98], 10); // L is leaftlet global obj and 10 is zoom level

new ResizeObserver(() => map.invalidateSize()).observe(map.getContainer()); // the header can grow after login info loads, Leaflet only notices window resizes

// Layers
const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "© OpenStreetMap contributors",
});

const topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
  attribution:
    "Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap",
});

const satellite = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  {
    attribution: "© Esri",
  },
);

const baseLayers = {
  Street: osm,
  Topographic: topo,
  Satellite: satellite,
};

L.control.layers(baseLayers).addTo(map);
osm.addTo(map); // default layer

const LAND_STATUS_TEXT = {
  OPEN: 'Open',
  RESTRICTED: 'Restricted access',
  PERMIT_REQUIRED: 'Permit required',
  CLOSED: 'Closed',
  UNKNOWN: 'Unknown',
};

// FILTER BUTTONS
// Menus
const lengthMenu = document.getElementById('length-menu');
const depthMenu = document.getElementById('depth-menu');
const provinceMenu = document.getElementById('province-menu');
// Btns
const lengthBtn = document.getElementById('length-btn');
const depthBtn = document.getElementById('depth-btn');
const provinceBtn = document.getElementById('province-btn');

//Length button
lengthBtn.addEventListener('click', () => {
    const isOpen = !lengthMenu.classList.contains('hidden');
    closeAllMenus();
    if (!isOpen) lengthMenu.classList.remove('hidden'); // If it's already open so skip this but if not make it open
});
//Depth button
depthBtn.addEventListener('click', () => {
    const isOpen = !depthMenu.classList.contains('hidden');
    closeAllMenus();
    if (!isOpen) depthMenu.classList.remove('hidden');
});

//Province button
provinceBtn.addEventListener('click', () => {
    const isOpen = !provinceMenu.classList.contains('hidden');
    closeAllMenus();
    if (!isOpen) provinceMenu.classList.remove('hidden');
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('.filter-group')) {
        closeAllMenus();
    }
});

function closeAllMenus() {
    lengthMenu.classList.add('hidden');
    depthMenu.classList.add('hidden');
    provinceMenu.classList.add('hidden');
}

// ---- FILTER STUFF ----

// Length and Depth
const Lmin = document.getElementById('length-min');
const Lmax = document.getElementById('length-max');
const Dmin = document.getElementById('depth-min');
const Dmax = document.getElementById('depth-max');

let activeLMin = '';
let activeLMax = '';
let activeDMin = '';
let activeDMax = '';
let activeProvince = '';
let activeSearch = '';

Lmin.addEventListener('input', () => {
    activeLMin = Lmin.value;
    loadCaves();
});

Lmax.addEventListener('input', () => {
    activeLMax = Lmax.value;
    loadCaves();
});

Dmin.addEventListener('input', () => {
    activeDMin = Dmin.value;
    loadCaves();
});

Dmax.addEventListener('input', () => {
    activeDMax = Dmax.value;
    loadCaves();
});


// Province
const provinceSelect = document.getElementById('province-select');

provinceSelect.addEventListener('change', () => {
    activeProvince = provinceSelect.value; // '' = "All provinces"
    loadCaves();
});

// Fill the dropdown from GET /api/cave/provinces (FR-02)
async function loadProvinces() {
    try {
        const res = await fetch('/api/cave/provinces', { credentials: "include" });
        if (!res.ok) return; // loadCaves already handles 401/403 redirects
        const data = await res.json();

        for (const province of data.data) {
            const option = document.createElement('option');
            option.value = province;
            option.textContent = province; // textContent, not innerHTML
            provinceSelect.appendChild(option);
        }
    } catch (err) {
        console.log(err);
    }
}
loadProvinces();

// Who is looking at the map? Contributors get request links in the popup (FR-06.13) and, in step 8, "propose new cave"
let userRole = null;

async function loadUserRole() {
    try {
        const res = await fetch('/api/auth/me', { credentials: "include" });
        if (!res.ok) return; // loadCaves already handles 401/403 redirects, links just stay hidden
        userRole = (await res.json()).data.user_role;
        if (userRole === 'ADMIN') proposeBtn.textContent = 'Add new cave'; // admins add it directly, no request
        if (userRole === 'CONTRIBUTOR' || userRole === 'ADMIN') proposeBtn.hidden = false; // FR-06.14
    } catch (err) {
        console.log(err);
    }
}

const roleLoaded = loadUserRole();

// PROPOSE NEW CAVE (FR-06.14): button → pick mode → click the map → ADD form with coordinates filled in
const proposeBtn = document.getElementById('propose-btn');
const proposeHint = document.getElementById('propose-hint');
const proposeCoords = document.getElementById('propose-coords');
let picking = false;

function setPicking(on) {
    picking = on;
    proposeBtn.hidden = on;  // button ↔ hint swap
    proposeHint.hidden = !on;
    proposeCoords.textContent = ''; // no old numbers from the last time
    map.getContainer().style.cursor = on ? 'crosshair' : ''; // shows you're choosing a spot, not dragging
}

proposeBtn.addEventListener('click', () => setPicking(true));
document.getElementById('propose-cancel').addEventListener('click', () => setPicking(false));
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && picking) setPicking(false);
});

map.on('click', (e) => {
    if (!picking) return; // normal map clicks do nothing, as before
    const { lat, lng } = e.latlng.wrap(); // wrap(): longitude stays in -180..180 even after panning around the world
    window.location.href =
        `/pages_html/request.html?type=ADD&lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`; // 6 decimals ≈ 10 cm, plenty
});

// Live coordinates under the cursor while picking a spot
map.on('mousemove', (e) => {
    if (!picking) return;
    const { lat, lng } = e.latlng.wrap(); // same wrap and decimals as the click, so the form gets what is shown here
    proposeCoords.textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
});

// Search box: name OR code (FR-02)
const searchInput = document.getElementById('search-input');
let searchTimer;

searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer); // debounce: wait until typing stops, or every key reloads thousands of pins
    searchTimer = setTimeout(() => {
        activeSearch = searchInput.value.trim();
        loadCaves();
    }, 300);
});

let latestLoad = 0; // number of the newest loadCaves call

// Load caves 
const caveParam = new URLSearchParams(window.location.search).get('cave'); // map.html?cave=TN0002: opened from a homepage suggestion
if (caveParam) roleLoaded.then(() => goToCave({ cave_code: caveParam })); // wait for the role, or the popup misses the contributor links
else {
    activeSearch = (new URLSearchParams(window.location.search).get('search') || '').trim(); // map.html?search=chiang: opened with the homepage Search button
    searchInput.value = activeSearch;
    loadCaves().then(() => {
        // Show all the results, they can be far away from the default view
        if (activeSearch && markersByCode.size > 0) map.fitBounds(markerGroup.getBounds(), { maxZoom: 15 });
    });
}

async function loadCaves() {
    const loadId = ++latestLoad;
  try {
    // URL
    const url = new URL('/api/cave/map', window.location.origin);

    // Filters
    if (activeLMin !== '') url.searchParams.append('length_min', activeLMin); // This !== '' is for like prevention. Normally if 0 passed down JS won't read because its falsy
    if (activeLMax !== '') url.searchParams.append('length_max', activeLMax); // so add !== '' make JS thinks it might also be '' so it runs
    if (activeDMin !== '') url.searchParams.append('depth_min', activeDMin); // the !== '' thing when the input is empty, .value returns an empty string '', not null or 0
    if (activeDMax !== '') url.searchParams.append('depth_max', activeDMax);
    if (activeProvince !== '') url.searchParams.append('province', activeProvince);
    if (activeSearch !== '') url.searchParams.append('search', activeSearch);

    const res = await fetch(`${url}`, {
      credentials: "include",
    });
    if (res.status === 401) return window.location.href = 'login.html'; // not logged in
    if (res.status === 403) return showTermsModal(); // terms not accepted (blocked accounts get bounced to login from there)
    if (!res.ok) throw new Error("Data not found LOL");
    const data = await res.json();
    if (loadId !== latestLoad) return; // a newer search or filter has started, so these caves are outdated
    const caves = data.data;

    console.log(caves);

    loadMarkers(caves);

  } catch (err) {
    console.log(err);
  }
}

// POPUP + TOOLTIP, built from DOM nodes with textContent, never an HTML string.
// Cave names now come from contributors too (approved ADD), so "<img onerror=...>" in a name must stay plain text
function sizeText(value) {
    return parseFloat(value) === 0 || value === null ? 'Unknown' : `${value}m`;
}

function addLine(parent, text) {
    parent.append(text, document.createElement('br')); // append() with a string makes a text node, not HTML
}

function buildTooltip(cave) {
    const box = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = `${cave.cave_code} ${cave.cave_name}`;
    box.append(title, document.createElement('br'));
    addLine(box, `Length: ${sizeText(cave.cave_length)}`);
    addLine(box, `Depth: ${sizeText(cave.cave_depth)}`);
    return box;
}

// FR-06.13: same two links as the cave page, contributors only
function buildRequestLinks(cave) {
    const box = document.createElement('div');
    const caveCode = encodeURIComponent(cave.cave_code);

    const edit = document.createElement('a');
    edit.href = `/pages_html/request.html?type=EDIT&code=${caveCode}`;
    edit.textContent = 'Suggest an edit';

    const del = document.createElement('a');
    del.href = `/pages_html/request.html?type=DELETE&code=${caveCode}`;
    del.textContent = 'Request deletion';

    box.append(edit, ' | ', del);
    return box;
}

// Admins change caves directly, no request needed
function buildAdminActions(cave) {
    const box = document.createElement('div');
    
    const edit = document.createElement('a');
    edit.href = `/pages_html/request.html?type=EDIT&code=${encodeURIComponent(cave.cave_code)}`;
    edit.textContent = 'Edit cave';

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.textContent = 'Delete cave';
    deleteBtn.addEventListener('click', async () => {
        if (!confirm(`Delete ${cave.cave_code} ${cave.cave_name}? It will disappear for everyone.`)) return;

        deleteBtn.disabled = true; // no double delete from a double click
        try {
            const res = await fetch(`/api/admin/caves/${encodeURIComponent(cave.cave_code)}`, {
                method: 'DELETE',
                credentials: "include",
            });
            if (res.status === 401) return window.location.href = 'login.html';
            if (!res.ok) {
                const data = await res.json();
                alert(data.error || 'Cave could not be deleted.');
                return;
            }
            await loadCaves(); // reload the pins, the deleted one is gone
        } catch (err) {
            console.log(err);
            alert('Something went wrong. Try again later.');
        } finally {
            deleteBtn.disabled = false;
        }
    });

    box.append(edit, ' | ', deleteBtn);
    return box;
}

const DEFAULT_CAVE_IMAGE = '/images/default-cave.svg';

// Cave photo for the popup, or the default drawing if the cave has none
function buildThumbnail(cave) {
    const img = document.createElement('img');
    img.className = 'popup-thumbnail';
    img.alt = cave.thumbnail_image_id ? `Photo of ${cave.cave_name}` : 'No photo yet';
    img.addEventListener('error', () => {
        img.src = DEFAULT_CAVE_IMAGE;
        img.alt = 'Photo could not be loaded';
    }, { once: true }); // once: no endless loop if the default image fails too
    img.src = cave.thumbnail_image_id
        ? `/api/cave/images/${cave.thumbnail_image_id}`
        : DEFAULT_CAVE_IMAGE;
    return img;
}

function buildPopup(cave) {
    const box = document.createElement('div');

    const link = document.createElement('a');
    link.href = `/pages_html/cavepage.html?code=${encodeURIComponent(cave.cave_code)}`;
    const title = document.createElement('b');
    title.textContent = `${cave.cave_code} ${cave.cave_name}`;
    link.appendChild(title);
    box.append(link, document.createElement('br'));
    box.appendChild(buildThumbnail(cave));

    const isWarning = cave.cave_land_status !== 'OPEN';
    addLine(box, [cave.cave_locality, cave.cave_province].filter(Boolean).join(', ') || 'Location not recorded');
    addLine(box, `${isWarning ? '⚠️ ' : ''}Land status: ${LAND_STATUS_TEXT[cave.cave_land_status] || 'Unknown'}`);
    addLine(box, `Exploration status: ${cave.cave_exploration_status ?? 'Unknown'}`);
    addLine(box, `Perspect: ${cave.cave_perspect ?? 'Unknown'}`);
    addLine(box, `Difficulty: ${cave.cave_difficulty ?? 'Not recorded'}`);
    if (cave.cave_tags?.length) addLine(box, `Tags: ${cave.cave_tags.join(', ')}`);
    addLine(box, `Length: ${sizeText(cave.cave_length)}`);
    addLine(box, `Depth: ${sizeText(cave.cave_depth)}`);
    box.append(`Coordinates: ${cave.cave_latitude}, ${cave.cave_longitude}`);
    
    // Every logged-in role can plan a trip, so no role check here
    const planTrip = document.createElement('div');
    const planTripLink = document.createElement('a');
    planTripLink.href = `/pages_html/trip.html?code=${encodeURIComponent(cave.cave_code)}`;
    planTripLink.textContent = 'Plan a trip to this cave';
    planTrip.appendChild(planTripLink);
    box.appendChild(planTrip);

    if (userRole === 'CONTRIBUTOR') box.appendChild(buildRequestLinks(cave));
    if (userRole === 'ADMIN') box.appendChild(buildAdminActions(cave));
    return box;
}

// Load markers
const markerGroup = L.markerClusterGroup().addTo(map); // Holds every cave marker and groups the close ones into numbered bubbles
const markersByCode = new Map(); // cave_code -> its pin, so a search suggestion can find it

function loadMarkers(caves) { 

    markerGroup.clearLayers(); // Remove old markers when new filter loaded

    const markers = [];
    markersByCode.clear(); // forget the pins that were just removed

  // Load markers
  for (const cave of caves) {
    // Marker
    const marker = L.marker([cave.cave_latitude, cave.cave_longitude])
      .bindTooltip(() => buildTooltip(cave), { permanent: false, sticky: false }) // function = built only when shown
      .bindPopup(() => buildPopup(cave));

    markers.push(marker);
    markersByCode.set(cave.cave_code, marker);

    marker.on("click", () => marker.closeTooltip()); // Make tooltip disappears when click marker
  }

    markerGroup.addLayers(markers); // All at once, much faster than adding thousands one by one
}

// A search suggestion was picked: show that cave, zoom to its pin and open its popup
async function goToCave(cave) {
    clearTimeout(searchTimer); // the search still waiting from typing is no longer needed
    searchInput.value = cave.cave_code;
    activeSearch = cave.cave_code;
    await loadCaves();

    const marker = markersByCode.get(cave.cave_code);
    if (!marker) { // a length, depth or province filter hides this cave, so open its page instead
        window.location.href = `/pages_html/cavepage.html?code=${encodeURIComponent(cave.cave_code)}`;
        return;
    }

    map.setView(marker.getLatLng(), 15, { animate: false });
    markerGroup.zoomToShowLayer(marker, () => marker.openPopup()); // also works if the pin is inside a numbered bubble
}