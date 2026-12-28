// ─── SLIDESHOW ────────────────────────────────────────
//All the pictures with slide class now are'nt visible by .slide { opacity: 0; } in css
const slides = document.querySelectorAll('.slide'); //Select all elements with the class 'slide' and store them in the 'slides' variable | slides[0,1...4]
let current = 0; //Initialize the 'current' index to 0

slides[current].classList.add('active'); //Add the 'active' class to the first slide class (slides[0]) , which will make it visible by css | .slide.active { opacity: 1; }

setInterval(() => { //Set an interval to execute the following code every 4 seconds
    slides[current].classList.remove('active'); //Remove the 'active' class from the current slide to make the current slide(slides[0]) invisible again
    current = (current + 1) % slides.length;//+ the current index by 1 and loop back to index 0 when it reaches the end of the slides array with % slides.length (= 5) 
    slides[current].classList.add('active');//Add the 'active' class to the next slide to make it visible again
}, 4000);

// ─── SEARCH ───────────────────────────────────────────
// A search suggestion was picked. There is no map here, so open the map page zoomed to that cave
function goToCave(cave) {
    window.location.href = `map.html?cave=${encodeURIComponent(cave.cave_code)}`;
}

// Search button or Enter: open the map with every cave that matches. Logged-out visitors get sent to login from there
function openMapSearch() {
    const text = document.getElementById('search-input').value.trim();
    window.location.href = text ? `map.html?search=${encodeURIComponent(text)}` : 'map.html';
}

document.getElementById('search-btn').addEventListener('click', openMapSearch);
document.getElementById('search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') openMapSearch();
});