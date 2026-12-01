# Pantry Ledger

Pantry Ledger is a household-isolated pantry expiry and food-waste tracker built with Node.js, Express, SQLite, EJS, vanilla CSS/JavaScript, Jest, and Supertest.

## Features

- Products, storage locations, dated inventory batches, prices, and exact quantities
- Transactional consume, discard, adjust, and restock actions
- Immutable command and event ledger with idempotent mutation keys
- First-expiring, first-out (FEFO) consumption across batches
- Expired, expiring-soon, low-stock, shopping-list, and monthly waste-cost views
- Manual entry and atomic CSV import, with CSV and JSON inventory exports
- Authentication, household isolation, CSRF protection, Helmet, rate limiting, validation, and SQLite-backed sessions
- Responsive, keyboard-accessible EJS pages with filters and pagination
- Migrations, indexes, seed data, health endpoint, graceful shutdown, tests, and Docker packaging

## Requirements

- Node.js 20 or newer
- A C++ build toolchain only if a prebuilt `better-sqlite3` binary is unavailable for your platform

## Local setup

```powershell
npm install
Copy-Item .env.example .env
$env:SESSION_SECRET = "replace-with-a-long-random-value"
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. Seed credentials are:

- Email: `demo@example.com`
- Password: `pantry-demo-2026`

Environment files are not loaded automatically to keep dependencies minimal. Set variables in the process environment or through your deployment platform.

## Commands

| Command           | Purpose                                |
| ----------------- | -------------------------------------- |
| `npm start`       | Start the production server            |
| `npm run dev`     | Start with Node's file watcher         |
| `npm run migrate` | Apply pending ordered SQL migrations   |
| `npm run seed`    | Add an idempotent demo household       |
| `npm test`        | Run Jest and Supertest suites serially |

## Data model and units

Quantities are stored as integer thousandths (`quantity_milli`) to avoid floating-point stock drift. Every product has one declared unit from `g`, `kg`, `ml`, `l`, `item`, `pack`, `can`, or `jar`.

Units are labels and compatibility boundaries, not conversion promises. A product tracked in `g` is distinct from one tracked in `kg`; Pantry Ledger does not convert between them and never converts volume to mass. Pick the unit in which the household consistently records that product.

Stock mutations use SQLite `IMMEDIATE` transactions. A command row, all affected batch quantities, and immutable event rows commit or roll back together. The household-scoped idempotency key means a repeated form submission returns the first command rather than applying stock twice. Consumption without a selected batch uses FEFO ordering by use-by date, then best-before date, purchase date, and batch ID.

Discard cost is proportional to the batch purchase price:

$$
\text{waste cost} = \operatorname{round}\left(\text{batch price} \times \frac{\text{discarded quantity}}{\text{initial quantity}}\right)
$$

## CSV import

Imports accept UTF-8 CSV files up to 1 MB and 500 data rows. The whole import is atomic. Use this header:

```csv
name,category,unit,location,quantity,purchase_date,best_before_date,use_by_date,price
Greek yogurt,Dairy,item,Fridge,4,2026-10-30,,2026-11-08,5.99
Rice,Grains,g,Pantry,1500,2026-10-30,2027-10-30,,8.25
```

Dates are optional ISO `YYYY-MM-DD` values. Location names must already exist. A row with an invalid unit, location, quantity, date, or price rejects the entire file.

## HTTP and security

- `GET /health` is public and returns `{"status":"ok"}` after a database probe.
- All pantry routes require an authenticated SQLite-backed session.
- Every state-changing route requires a session-bound CSRF token.
- Helmet sets browser security headers and a restrictive content security policy.
- Requests are rate-limited to 300 per 15 minutes per client.
- SQL uses prepared parameters. Repository queries include the active household ID.
- Passwords use Node's built-in `scrypt` with per-password random salts.
- Set `SESSION_SECRET` to a random value of at least 32 characters in production.
- Set `TRUST_PROXY=1` only behind a trusted reverse proxy that terminates HTTPS.

## Docker

Build and run with a named volume so the SQLite database survives container replacement:

```powershell
docker build -t pantry-ledger .
docker volume create pantry-ledger-data
docker run --name pantry-ledger -p 3000:3000 `
  -e SESSION_SECRET="replace-with-a-long-random-value" `
  -e TRUST_PROXY=1 `
  -v pantry-ledger-data:/app/data `
  pantry-ledger
```

Do not deploy SQLite on an ephemeral container filesystem. Mount `/app/data` from a durable single-writer volume and back up both the database and its WAL state using SQLite's backup API or a provider snapshot while the service is quiesced. Run one application instance against a SQLite file; shared network filesystems and multiple writers are unsupported. For horizontal scaling, migrate the repository layer to a client-server database.

The server handles `SIGTERM` and `SIGINT`, stops accepting connections, closes SQLite, and exits. The image runs as an unprivileged user and includes a health check.

## Architecture

```text
src/
  db/             database connection, migrations, seed
  repositories/   parameterized household-scoped SQL
  services/       transactional inventory and import rules
  routes/         HTTP validation and response handling
  security/       passwords, CSRF, SQLite sessions
  views/          EJS pages and partials
  public/         vanilla CSS and JavaScript
tests/            service and Supertest integration tests
```

Migrations run automatically on startup and can also be applied with `npm run migrate`. Add future migrations as ordered SQL files under `src/db/migrations`; never edit an applied migration in a deployed environment.
