// Map initial setup
const map = L.map("map").setView([18.79, 98.98], 10); // L is leaftlet global obj and 10 is zoom level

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

// Load caves 
loadCaves();
async function loadCaves() {
  try {
    // URL
    const url = new URL('http://localhost:5000/api/cave/map');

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
    if (res.status === 403) return window.location.href = 'terms.html'; // terms not accepted (blocked accounts get bounced to login from there)
    if (!res.ok) throw new Error("Data not found LOL");
    const data = await res.json();
    const caves = data.data;

    console.log(caves);

    loadMarkers(caves);

  } catch (err) {
    console.log(err);
  }
}

// Load markers
let markers = []; // Keep track of markers, so when the loadCaves got called again, it'll knew the previous loaded markers setting and know who to delete

function loadMarkers(caves) { 

    markers.forEach(m => m.remove()); // Remove old markers when new filter loaded. THIS ONLY REMOVES FROM MAP DOESN'T INCLUDE ARRAY
    markers = []; // This is the real remove! I clears array 

  // Load markers
  for (const cave of caves) {
    // Marker
    const isWarning = cave.cave_land_status !== 'OPEN';
    const marker = L.marker([cave.cave_latitude, cave.cave_longitude])
      .bindTooltip(
        `
            <b>${cave.cave_code} ${cave.cave_name}</b><br>
            Length: ${parseFloat(cave.cave_length) === 0 || cave.cave_length === null ? "Unknown" : cave.cave_length + "m"}<br>
            Depth: ${parseFloat(cave.cave_depth) === 0 || cave.cave_depth === null ? "Unknown" : cave.cave_depth + "m"}<br>
            `,
        { permanent: false, sticky: false },
      ) // Make tooltip disappears when click marker
      .bindPopup(
        `
        <a href="/pages_html/cavepage.html?code=${cave.cave_code}"> <b>${cave.cave_code} ${cave.cave_name} </b></a><br>
        ${cave.cave_locality}, ${cave.cave_province}<br>
        ${isWarning ? '⚠️ ' : ''}Land status: ${LAND_STATUS_TEXT[cave.cave_land_status] || 'Unknown'}<br>
        Exploration status: ${cave.cave_exploration_status}<br>
        Perspect: ${cave.cave_perspect === null ? "Unknown" : cave.cave_perspect}<br>
        Difficulty: ${cave.cave_difficulty ?? "Not recorded"}<br>
        Length: ${parseFloat(cave.cave_length) === 0 || cave.cave_length === null ? "Unknown" : cave.cave_length + "m"}<br>
        Depth: ${parseFloat(cave.cave_depth) === 0 || cave.cave_depth === null ? "Unknown" : cave.cave_depth + "m"}<br>
        Coordinates: ${cave.cave_latitude}, ${cave.cave_longitude}
    `,
      )
      .addTo(map);

    markers.push(marker);

    marker.on("click", () => marker.closeTooltip()); // Make tooltip disappears when click marker
  }
}
