import 'dotenv/config'; // For .env, loads env file into process.env (must be first so it runs before app.js loads)
import app from './app.js'; // The whole app lives in app.js now so tests can import it without starting the server

// PORT STUFF
const PORT = process.env.PORT; // Picking up PORT from .env
app.listen(PORT, () => {
    console.log(`Sever running on port: http://localhost:${PORT}`);
    console.log(`Come here bro: http://localhost:5000/pages_html/homepage.html`);
});