// Runs before every test file (see "test" script in package.json)
process.env.NODE_ENV = 'test'; // app.js skips morgan logging when this is 'test'