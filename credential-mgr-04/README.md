# Vaultline Credential Manager

A responsive credential dashboard using Express, vanilla JavaScript, LocalStorage, and Node's built-in SQLite module. The browser uses LocalStorage for CRUD operations today; the API routes are placeholders for a future database-backed implementation.

## Structure

```text
credential-mgr-04/
|-- backend/
|   |-- database.js
|   `-- routes/
|       `-- credentials.js
|-- data/                  # Created automatically for the SQLite file
|-- public/
|   |-- app.js
|   |-- index.html
|   `-- style.css
|-- tests/
|   `-- app.test.js
|-- server.js
`-- package.json
```

## Run

Requires Node.js 22.5 or newer. The npm scripts enable Node's experimental `node:sqlite` module automatically.

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Test

```bash
npm test
```
