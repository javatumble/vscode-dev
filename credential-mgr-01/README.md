# Credential Manager

A local-first credential manager dashboard built with HTML, CSS, vanilla JavaScript, Node.js, and Express.

## Structure

```text
credential-manager/
|- public/                  # Browser application served by Express
|  |- index.html
|  |- styles.css
|  `- app.js                # LocalStorage persistence and UI behavior
|- src/
|  |- app.js                # Express application factory
|  |- server.js             # HTTP server entry point
|  |- routes/               # API endpoints
|  `- repositories/         # Persistence abstraction; swap for a DB implementation later
|- tests/                   # Jest tests
|- package.json
`- README.md
```

## Run

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Test

```bash
npm test
```

## Database migration

The route receives a repository with `findAll()` and `create()` methods. Replace `createInMemoryCredentialRepository()` with a database-backed implementation that keeps those methods, then inject it through `createApp({ credentialRepository })`.

The dashboard currently saves service and username metadata in LocalStorage. Do not store real passwords or secrets in LocalStorage in a production application.