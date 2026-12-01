# PawLog

PawLog is a household-scoped pet care, medication, and veterinary record application built with Node.js 22, Express 5, SQLite, EJS, and vanilla browser assets.

> “This application is a record-keeping tool and does not provide medical advice.”

## Development

```powershell
npm install
$env:DATABASE_PATH = "$PWD\data\pawlog.sqlite"
npm run migrate
npm run seed
$env:SESSION_SECRET = "replace-with-at-least-32-random-characters"
npm run dev
```

Development-only demo credentials are `owner@pawlog.test`, `caregiver@pawlog.test`, or `viewer@pawlog.test`, with password `PawLogDemo!2026`. The seed contains fictional data only. Change `DEMO_PASSWORD` to override the development password. Production seeding is blocked unless `ALLOW_DEMO_SEED=true` is explicitly set.

## Commands

- `npm start`: start the application and run idempotent migrations.
- `npm test`: run the Jest domain and native HTTP suites.
- `npm run migrate`: migrate `DATABASE_PATH`.
- `npm run seed`: add safe, idempotent demo data.
- `npm run backup`: create an online SQLite backup. Set `BACKUP_PATH` for an exact destination.

## Production

Set `NODE_ENV=production`, a randomly generated `SESSION_SECRET` of at least 32 characters, `DATABASE_PATH`, and optionally `PORT`. Terminate TLS at a trusted reverse proxy and forward only HTTPS traffic so Secure session cookies are transmitted. Restrict database and backup files to the service account, rotate backups, monitor `/health`, and do not enable demo seeding.

Run migrations as a release step before replacing the application process. Migrations are transactional and idempotent. The server also migrates at startup as a final safeguard. Back up the database before releases:

```powershell
$env:DATABASE_PATH = "C:\pawlog-data\pawlog.sqlite"
$env:BACKUP_PATH = "C:\pawlog-backups\before-release.sqlite"
npm run backup
npm run migrate
```

Sessions are stored in SQLite and bound to constant-time-checked CSRF tokens. Passwords use Node `crypto.scrypt`; raw session IDs are never persisted. Authorization is checked against the active household on every owned query. Login requests are rate-limited and Helmet supplies security headers.

## Docker

```powershell
docker build -t pawlog .
docker run --rm -p 3000:3000 -e SESSION_SECRET="replace-with-at-least-32-random-characters" -v pawlog-data:/data pawlog
```

The image runs as a non-root user, stores SQLite at `/data/pawlog.sqlite`, declares `/data` as a persistent volume, and includes a health check. Backups must be copied to durable storage outside the container lifecycle.

## Testing

Tests use Jest and Node’s built-in `fetch` against a real HTTP server listening on port `0`. Each HTTP test owns a separate cookie jar. Supertest is neither installed nor used. Temporary databases are removed explicitly after each suite.
