# Vaultline Credential Manager

A local-first credential dashboard built with HTML, CSS, vanilla JavaScript, Node.js, and Express. Credentials are currently stored in browser `localStorage`; the API router provides the boundary for adding a database-backed persistence layer later.

## Project structure

```text
credential-mgr-03/
|-- public/
|   |-- index.html
|   |-- style.css
|   `-- app.js
|-- routes/
|   `-- credentials.js
|-- tests/
|   `-- app.test.js
|-- server.js
|-- package.json
`-- README.md
```

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Test

```bash
npm test
```
