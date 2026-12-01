# Hearth Vault

A privacy-focused home inventory and insurance evidence vault. It keeps household records in SQLite and stores evidence files in a private local data directory that is never exposed as static content.

## Features

- Household authentication with Node's built-in `scrypt`, opaque database sessions, owner/editor/viewer roles, CSRF protection, Helmet 7, and rate limiting
- Rooms, categories, searchable and paginated items, serial numbers, dates, values, warranties, notes, and audit events
- PDF, PNG, and JPEG evidence with randomized server names, extension/MIME/signature validation, a 10 MB limit, path traversal defense, authorization checks, and controlled download headers
- Printable whole-home and room reports, category totals, warranty views, and CSV/JSON exports
- Transactional migrations and writes, foreign keys, WAL mode, and indexes for household-scoped queries

## Local setup

Requirements: Node.js 20 or newer and npm.

```sh
npm install
copy .env.example .env
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. The optional seed accounts are:

- `owner@example.test`
- `viewer@example.test`
- Password: `ChangeMe-Seed-2026!`

The seed contains fictional records and no documents. Delete it or change the password before using the application beyond local evaluation. For development, use `npm run dev`. Run tests with `npm test`.

## Configuration

| Variable            | Default               | Purpose                                                        |
| ------------------- | --------------------- | -------------------------------------------------------------- |
| `PORT`              | `3000`                | HTTP listening port                                            |
| `DATABASE_PATH`     | `./data/vault.sqlite` | SQLite database file                                           |
| `DATA_DIR`          | `./data`              | Private application data root; uploads use its `uploads` child |
| `SESSION_TTL_HOURS` | `24`                  | Login session lifetime                                         |
| `TRUST_PROXY`       | `0`                   | Set to `1` behind one trusted reverse proxy                    |
| `NODE_ENV`          | `development`         | Set to `production` for secure cookies and production behavior |

Terminate TLS at a trusted reverse proxy in production. Set `TRUST_PROXY=1` only when the app has exactly one trusted proxy hop. Production cookies require HTTPS.

## Persistent storage

Local evidence files and SQLite **must be on a persistent volume**. Ephemeral container filesystems will lose both inventory records and attachments during replacement. Keep `DATABASE_PATH` and `DATA_DIR` on the same mounted volume so they are backed up together.

```sh
docker compose up --build -d
```

The included Compose file mounts the named volume `vault-data` at `/data`. For Kubernetes or another platform, mount a persistent volume at `/data`, set `DATA_DIR=/data` and `DATABASE_PATH=/data/vault.sqlite`, and use a single application replica. SQLite on a network filesystem requires filesystem locking semantics; use a block-backed `ReadWriteOnce` volume where possible.

Check readiness at `GET /health`. The endpoint tests database access and returns `200 {"status":"ok"}` or `503`.

## Backups

Back up both the SQLite database and the entire uploads directory. Do not copy a live WAL database as a single file.

1. Create a consistent SQLite snapshot with `sqlite3 /data/vault.sqlite ".backup '/backup/vault.sqlite'"`, or briefly stop the application and copy `vault.sqlite`, `vault.sqlite-wal`, and `vault.sqlite-shm` together.
2. Copy `/data/uploads` while preserving filenames and permissions.
3. Encrypt backups, restrict access, and test restoration regularly.
4. To restore, stop the app, restore the database and matching uploads directory, verify ownership, then restart and check `/health`.

Retention and off-site copies should follow the sensitivity of receipts, serial numbers, addresses, and photos. A backup without uploads is incomplete; uploads without their database metadata cannot be resolved.

## Storage adapter

Routes depend on the adapter returned by `src/storage/index.js`, not on Express static files. An adapter implements:

```js
await adapter.put(buffer, extension); // returns an opaque storage key
adapter.createReadStream(key); // returns a readable stream
await adapter.delete(key);
```

`LocalStorageAdapter` writes mode-`0600` files beneath `<DATA_DIR>/uploads` and accepts only generated keys. To add S3-compatible storage later, implement the same interface, keep buckets private, use server-side encryption, and return streams through the existing authorized download route. Do not expose public object URLs or store cloud credentials in SQLite.

## Security notes

- Uploads are held in memory only after Multer enforces one file and the size limit. Extension and browser-supplied MIME must agree, then magic bytes are checked before storage.
- The upload directory is never passed to `express.static`; every download rechecks household ownership.
- CSV cells beginning with spreadsheet formula markers are prefixed to prevent formula execution.
- Authentication failures, logins, record changes, evidence changes, and role changes create audit events.
- Metadata is household-scoped in every record query. Viewers can read but cannot modify inventory or evidence.
- This app does not provide malware scanning. Add a quarantine/scanning adapter before accepting uploads from untrusted users.

## Project layout

```text
migrations/       versioned SQLite migrations
public/           static CSS and browser JavaScript only
src/db/           database bootstrap, migration, seed, and audit helpers
src/middleware/   authentication, CSRF, and upload controls
src/routes/       auth, inventory, evidence, report, and settings routes
src/services/     password and validation services
src/storage/      storage adapter interface and local implementation
src/views/        EJS pages and partials
test/             Jest service and Supertest security tests
```
