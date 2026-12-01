# Hearth

Hearth is a server-rendered home renovation and DIY tracker for scope, tasks, dependencies, purchases, contractors, quotes, decisions, change orders, notes, and budgets. It uses Express, SQLite, EJS, vanilla CSS/JavaScript, and Jest.

## Features

- Household roles: owner, editor, and viewer
- Accessible kanban task controls with dependency-cycle prevention
- Source-derived budget, spend, and variance summaries
- Atomic change-order approval for scope and budget adjustments
- Overdue tasks, contractor contact history, quotes, and decision log
- Project search, pagination, CSV export, and printable reports
- Scrypt password hashing, persistent sessions, CSRF protection, Helmet, rate limiting, and Zod validation
- Ordered migrations, indexes, health endpoint, seed data, and graceful shutdown

Money is stored exclusively as integer minor units. Display values are derived at the view boundary. Project totals are calculated from the base budget, approved adjustment records, task costs, and purchases; no cached total columns are maintained.

## Local setup

Requires Node.js 20 or newer.

```powershell
npm install
Copy-Item .env.example .env
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. Seed login:

- Email: `owner@example.com`
- Password: `renovate123!`

Change the seed password or remove the seed user before exposing a deployment publicly.

## Commands

```powershell
npm run dev       # restart on source changes
npm run migrate   # apply pending migrations
npm run seed      # idempotently add demo records
npm test          # run Jest service tests
npm start         # production-style start
```

## Security and authorization

All modifying requests require a session-bound CSRF token. Project access is resolved through household membership for every project route. Editors can update operational records; only owners can approve change orders. Login sessions are HTTP-only, same-site cookies persisted in SQLite.

Set a long random `SESSION_SECRET` in production. TLS should terminate at the hosting platform or reverse proxy; production cookies are marked secure. The app trusts one proxy hop in production.

## Database and backups

The default database is `data/renovation.db`; set `DATABASE_PATH` to override it. SQLite runs with foreign keys, WAL mode, a busy timeout, and indexes on access and reporting paths.

Back up the persistent volume regularly. For a consistent online copy, run SQLite's backup command inside the container:

```sh
sqlite3 /app/data/renovation.db ".backup '/app/data/renovation-backup.db'"
```

Copy the backup file off the volume. Test restores periodically. Keep the database on a local persistent disk, not an NFS or ephemeral filesystem.

## Docker

Create `.env` with a production secret, then run:

```powershell
docker compose up --build -d
```

The named `hearth-data` volume persists SQLite independently of the container. Migrations run automatically when the app starts. Check readiness at `GET /health`; a healthy response is `{"status":"ok"}`.

## Low-cost deployment

Deploy the Dockerfile as one small Node container on a provider that offers a persistent disk, such as Fly.io, Railway, Render, or a small VPS.

1. Mount one persistent volume at `/app/data`.
2. Set `DATABASE_PATH=/app/data/renovation.db`, `NODE_ENV=production`, and a random `SESSION_SECRET`.
3. Expose container port `3000` and configure the platform health check as `/health`.
4. Run exactly one application instance. SQLite is intentionally local and this app has no realtime or multi-node infrastructure.
5. Configure volume snapshots or copy SQLite backup files to inexpensive object storage.

For very small households, 256-512 MB RAM and one shared CPU are generally sufficient. Scale vertically if needed; do not add replicas while using the same SQLite file.

## Tests

Jest service tests cover dependency cycles, role permissions, exact money conversion, source-derived totals, change-order transaction rollback, and project status rules.
