# PawLog

PawLog is a private household pet care and medication record. It coordinates scheduled doses, administrations, meals, symptoms, weights, vaccinations, appointments, notes, and caregiver handoffs.

> **PawLog is a record-keeping tool, not medical advice.** Contact a veterinarian about symptoms, medication questions, emergencies, and treatment decisions. Household-entered records may be incomplete or inaccurate.

## Features

- Today dashboard with in-app reminders and overdue dose indicators
- Separate prescription schedules, generated doses, and immutable administration events
- Auditable given, skipped, late, duplicate, and as-needed medication events
- Transactional dose recording with unique idempotency keys
- Medication history, weight trend, CSV export, and printable veterinary summary
- Owner, caregiver, and read-only viewer household roles
- CSRF protection, Helmet headers, durable secure sessions, login rate limiting, and Zod validation
- Versioned SQLite migrations, foreign keys, WAL mode, indexes, online backups, health checks, and graceful shutdown
- Responsive, keyboard-accessible EJS interface using vanilla CSS and JavaScript

No SMS or email is sent. Reminders appear only in the in-app dashboard.

## Local setup

Requirements: Node.js 20 or newer and npm.

```powershell
Copy-Item .env.example .env
npm install
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000` and sign in with:

- Email: `alex@example.com`
- Password: `demo-password`

Change seeded credentials before using real records. Generate a long random `SESSION_SECRET` for `.env`; production startup rejects secrets shorter than 32 characters.

## Commands

```text
npm run dev       Start with Node watch mode
npm start         Start the application
npm run migrate   Apply pending migrations
npm run seed      Add idempotent demonstration data
npm test          Run Jest unit and HTTP integration tests
npm run backup    Create an online, consistent SQLite backup
```

Tests cover daylight-saving transitions, multiple daily doses, end dates, changed prescription boundaries, dose idempotency/rollback, CSRF, health, login, and dashboard rendering. The configured internal npm registry does not contain Supertest; at the user's direction, HTTP integration coverage uses Node's HTTP client against a real child server instead. To use Supertest, install it from a registry that provides it and replace the request helper in `test/app.test.js`.

## Medication audit model

`medication_schedules` stores effective prescription periods and local wall-clock times. The pure `generateScheduledDoses` service expands those rules into UTC `scheduled_doses` while retaining the local date and named IANA time zone. `dose_events` records what a caregiver actually did.

A network retry with the same idempotency key returns the original event. A genuinely repeated administration uses a new key and remains visible as a second event. Changing a prescription closes the old schedule and links it to the replacement instead of rewriting history.

## Backups

`npm run backup` uses SQLite's online backup API, so it is safe with WAL mode while the app is running. Backups default to `./backups`; set `BACKUP_DIRECTORY` to change it. Schedule the command with Task Scheduler, cron, or your platform scheduler, copy backups off-host, encrypt them, and periodically test restoration:

```powershell
Copy-Item backups\pawlog-TIMESTAMP.db data\restored.db
$env:DATABASE_PATH='./data/restored.db'; npm run migrate
```

Stop the restored test instance before replacing a live database. Retention, encryption, access control, and off-site copies are deployment responsibilities because these files may contain sensitive household records.

## Docker and persistent SQLite

```powershell
docker build -t pawlog .
docker run --rm -p 3000:3000 `
  -e SESSION_SECRET='replace-with-a-long-random-secret' `
  -e DATABASE_PATH='/app/data/pawlog.db' `
  -v pawlog-data:/app/data `
  -v pawlog-backups:/app/backups `
  pawlog
```

The SQLite file **must** live on a persistent local block volume. Do not store it in an ephemeral container layer, on NFS/SMB, or on storage that does not reliably support SQLite file locks. Run one application replica per database file. For multiple replicas or networked storage, migrate to a client/server database.

Terminate containers with `SIGTERM` and allow at least 10 seconds for graceful shutdown. Put TLS at the reverse proxy; production cookies are `Secure`, `HttpOnly`, and `SameSite=Lax`, and Express trusts one proxy hop in production.

## Data and privacy

- Keep `.env`, `data/`, and `backups/` out of source control.
- Restrict filesystem and volume access to the application account.
- Use unique caregiver accounts and assign the least-privileged role.
- CSV and print exports contain private records; handle them accordingly.
- Review old caregiver access and backup retention regularly.
