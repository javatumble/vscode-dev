# Home Continuity Planner

A self-hosted household emergency readiness planner built with Node.js, Express, SQLite, EJS, vanilla CSS/JavaScript, and Jest. It tracks people, contacts, meeting locations, evacuation actions, utility instructions, supplies and expirations, document references, pet and accessibility needs, and drills. Printed plans require no network connection or third-party service.

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm install
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. Fictional seed login:

- Email: `alex.morgan@example.test`
- Password: `ReadyHome!2026`

Change seeded credentials before using the app with real information. Copy `.env.example` to `.env` if your process manager loads env files, or set the values in the hosting environment. The app itself deliberately does not add an env-file parser.

## Data handling

Every record query is scoped to the signed-in user's `household_id`. Owners and editors can make changes; viewers are read-only. Sensitive plan, supply, and drill records must be marked with the **Sensitive** checkbox. They are excluded from ordinary JSON/CSV exports and printable plans. Including them in an export requires both enabling the option and typing `INCLUDE`.

Do not enter government identifiers, account passwords, private keys, recovery codes, or full financial credentials. Use a physical location or encrypted-vault reference instead of recording the secret itself.

`RETENTION_DAYS` controls automatic retention of audit events (minimum 30 days, default 365). Expired sessions are removed on startup. Emergency plan records are not automatically deleted because silent deletion could undermine continuity; household editors delete those records explicitly.

## Security controls

- Passwords use Node's `scrypt` with a unique 128-bit salt.
- Sessions are stored in SQLite, rotated after login/registration, expire after eight hours, and use `HttpOnly` and `SameSite=Strict` cookies.
- Set `COOKIE_SECURE=true` behind HTTPS in production.
- Synchronizer CSRF tokens are bound to each session and checked with constant-time comparison.
- Helmet sets defensive headers and a restrictive script content policy.
- Global and authentication-specific rate limits reduce brute-force and resource-exhaustion attempts.
- Zod validates write inputs; SQLite constraints and foreign keys provide a second boundary.
- Authorization checks happen before writes, and update/delete queries include the household ID.
- Audit events capture registration, login, exports, creates, and deletes without storing request bodies or passwords.
- CSV values are quoted and formula-prefixed values are neutralized.

Use a long random `SESSION_SECRET`, terminate TLS at a trusted reverse proxy, restrict database and backup filesystem permissions, and do not expose the application directly to the public internet without monitoring and patch management.

## Threat model

**Assets:** household locations and procedures, contact details, medical/accessibility notes, document references, sessions, password hashes, exports, and backups.

**Likely adversaries:** an unauthenticated internet attacker, a user from another household, someone with temporary browser access, malicious imported text intended to exploit CSV software, and an attacker who obtains a database or backup file.

**Trust boundaries:** browser to Express, authenticated user to household-scoped service methods, Express to the SQLite file, and the application host to backup storage. Reverse proxies must preserve HTTPS semantics; only the app process and backup operator should read the data directory.

**Mitigations:** authentication, role authorization, household-scoped SQL, CSRF tokens, secure cookies, rate limiting, input limits and validation, output escaping through EJS, Helmet, audit events, explicit sensitive-field export confirmation, and CSV injection neutralization.

**Residual risks:** SQLite and backups are not encrypted by this app; a compromised host can read them. An authorized household member can view household data and can photograph or redistribute printouts. Denial of service remains possible against a single process. The app does not provide MFA, field-level encryption, breach alerts, or malware scanning. Protect the host with disk encryption, encrypted/offline backups, OS patching, access controls, and physical controls for printed plans.

## Backup and restore

Stop writes or use SQLite's online backup command so the database, WAL, and shared-memory state remain consistent.

```bash
sqlite3 ./data/planner.db ".backup './backups/planner-$(date +%F).db'"
sqlite3 ./backups/planner-2026-10-31.db "PRAGMA integrity_check;"
```

On Windows PowerShell, choose an explicit filename:

```powershell
sqlite3 .\data\planner.db ".backup '.\backups\planner-2026-10-31.db'"
sqlite3 .\backups\planner-2026-10-31.db "PRAGMA integrity_check;"
```

To restore: stop the app, preserve the current database separately, copy the verified backup to the configured `DATABASE_PATH`, ensure ownership/permissions match the service user, then start the app. Test restores periodically. Encrypt backups and keep at least one copy offline.

## Docker and deployment

```bash
docker build -t home-continuity .
docker run --rm -p 3000:3000 \
  -e SESSION_SECRET="$(openssl rand -hex 32)" \
  -e COOKIE_SECURE=false \
  -v home-continuity-data:/app/data \
  home-continuity
```

Set `COOKIE_SECURE=true` when serving through HTTPS. Mount `/app/data` on a durable local block volume; an ephemeral container filesystem will lose all records. Do not place a live SQLite database on NFS or an object-store mount. Run one application instance against one database file. For horizontal scaling, migrate to a client/server database rather than sharing SQLite across containers. Ensure the volume supports file locks and retains the `-wal` and `-shm` sidecars.

The process handles `SIGINT` and `SIGTERM`, stops accepting connections, then closes SQLite. `GET /health` checks database availability and is suitable for container health probes.

## Tests

```bash
npm test
```

Service tests cover household isolation, guarded sensitive exports, and scenario readiness calculations. Migrations run against an in-memory SQLite database during each test.

## Offline plans

Use **Print** to generate a clean plan without sensitive entries. Store copies where household members can reach them during power or network outages. Review after every drill and supply rotation. The printed plan contains all operational content directly; it does not depend on links, QR codes, third-party APIs, or internet connectivity.
