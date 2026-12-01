# Homekeep

Homekeep is a server-rendered home maintenance scheduler built with Node.js, Express, SQLite, EJS, vanilla CSS, and vanilla JavaScript. It tracks homes, assets, recurring tasks, completion history, costs, providers, warranties, notes, and document metadata without storing binary files.

## Requirements

- Node.js 22.5 or newer
- npm 10 or newer

The application uses Node's built-in `node:sqlite` driver. On Node 22 it is enabled by the included `--experimental-sqlite` script flag.

## Local setup

```bash
npm install
cp .env.example .env
npm run migrate
npm run seed
npm start
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`. Open `http://localhost:3000`. Seed credentials are `demo@example.com` / `DemoPassword123!`; change or remove this account outside local demonstration environments.

Development mode restarts on source changes:

```bash
npm run dev
```

## Configuration

| Variable         | Required   | Description                                                  |
| ---------------- | ---------- | ------------------------------------------------------------ |
| `NODE_ENV`       | No         | `development`, `test`, or `production`                       |
| `PORT`           | No         | HTTP port, default `3000`                                    |
| `DATABASE_PATH`  | No         | SQLite path, default `./data/maintenance.db`                 |
| `SESSION_SECRET` | Production | At least 32 characters; use a cryptographically random value |
| `TRUST_PROXY`    | No         | Set to `true` behind a trusted HTTPS reverse proxy           |

Production startup fails when the development session secret is still configured. Cookies are HTTP-only, SameSite=Lax, and Secure in production, so production traffic must arrive over HTTPS. If TLS terminates at a reverse proxy, set `TRUST_PROXY=true` and only expose the application through that proxy.

## Commands

```bash
npm test          # Jest and Supertest suite
npm run migrate   # apply pending SQL migrations
npm run seed      # idempotently add demonstration data
npm start         # production-style server
```

## Architecture

- `src/routes`: URL and middleware composition
- `src/controllers`: HTTP request and response handling
- `src/services`: recurrence, password, session, CSV, and maintenance domain logic
- `src/repositories`: parameterized SQLite queries
- `src/validation`: Zod request schemas
- `src/db/migrations`: ordered SQL schema migrations
- `src/views` and `src/public`: accessible EJS pages and static assets
- `tests`: domain and end-to-end HTTP coverage

Dates are stored as ISO-8601 calendar values (`YYYY-MM-DD`) and timestamps as UTC ISO-8601 values. Month and year recurrence clamps to the final valid day in the target month: January 31 plus one month becomes February 28 or 29, and leap day plus one year becomes February 28.

Security controls include scrypt password hashing, persistent server-side sessions, CSRF synchronizer tokens, Helmet headers, global and authentication rate limits, parameterized SQL, request size limits, secure cookie settings, and membership checks on every home-owned resource.

## Single-container deployment

Build and run with a named volume:

```bash
docker build -t homekeep .
docker volume create homekeep-data
docker run -d --name homekeep \
  -p 3000:3000 \
  -v homekeep-data:/app/data \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e TRUST_PROXY=true \
  --restart unless-stopped \
  homekeep
```

Place the container behind an HTTPS reverse proxy and forward `X-Forwarded-Proto`. Keep one application container attached to the SQLite volume; SQLite is not a shared network-database service and the volume must not be mounted by multiple writers. The container applies migrations during app startup and exposes `GET /health` for orchestration checks.

Back up the database from the host while writes are quiesced, or use SQLite's backup tooling against the mounted volume. Preserve the `.db`, `-wal`, and `-shm` files together when copying a live WAL database. Test restoration periodically before upgrading.

## Data and exports

Dashboard search and due-state filters are server-side and paginated. CSV export respects search text and includes all homes available to the signed-in member. Document records store names, types, dates, notes, and optional reference URLs only; binary upload storage is intentionally not implemented.
