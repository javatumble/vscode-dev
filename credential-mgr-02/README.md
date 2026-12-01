# Credential Manager Dashboard

A LocalStorage-first credential dashboard built with HTML, CSS, vanilla JavaScript, Node.js, and Express.

## Structure

```text
public/                 Frontend assets served by Express
  css/                  Stylesheets
  js/                   UI and LocalStorage data access
server/
  routes/               HTTP route handlers
  repositories/         Persistence boundary for future database adapters
tests/                  Jest API tests
```

## Run

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Test

```bash
npm test
```

The browser is currently the system of record through `public/js/storage.js`. When a database is added, replace the placeholder implementation in `server/repositories/credentialRepository.js` and extend the API routes; the frontend can then switch its data calls from LocalStorage to those endpoints.