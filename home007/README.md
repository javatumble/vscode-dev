# Groundwork Garden Planner

A self-hosted home garden planner built with Node.js, Express, SQLite, EJS, vanilla CSS/JavaScript, Jest, and Supertest. It uses manually entered frost dates and growing zones; no weather or plant API is required.

## What it manages

- Household-authorized gardens, beds, visual bed layouts, and an accessible table alternative
- Seeded crop rules, varieties, seed lots, indoor/direct sowings, succession groups, and transplants
- Pure UTC date calculations for sowing, transplant, and harvest windows
- Recurring care tasks, garden notes, harvest records, and expected-versus-actual yields
- CSV sowing import/export and printer-friendly seasonal plans
- Northern and southern hemisphere seasons, year boundaries, leap years, and unknown maturity dates

## Local setup

Requirements: Node.js 20 or newer and a build environment supported by `better-sqlite3` if a prebuilt binary is unavailable.

```powershell
npm install
$env:SESSION_SECRET = "use-a-long-random-value"
npm start
```

Open <http://localhost:3000>, create an account, and enter the frost dates for the garden. The application runs migrations and idempotently seeds its crop catalog at startup. Data defaults to `./data/garden.sqlite`.

Useful commands:

```powershell
npm test
npm run migrate
npm run seed
npm run dev
```

Configuration:

| Variable         | Default                | Purpose                                       |
| ---------------- | ---------------------- | --------------------------------------------- |
| `PORT`           | `3000`                 | HTTP port                                     |
| `DATABASE_PATH`  | `./data/garden.sqlite` | Persistent SQLite file                        |
| `SESSION_SECRET` | development fallback   | Cookie signing secret; required in production |
| `NODE_ENV`       | development            | Set to `production` for secure cookies        |

## CSV format

Exports and imports use these headers:

```csv
crop,variety,method,planned_date,actual_date,quantity,bed,succession_group
Carrot,Nantes,direct,2027-04-10,,30,North Bed,spring-carrots
```

`method` must be `indoor` or `direct`. Crop, variety, and optional bed names must already exist. Imports run in a transaction, so an invalid row prevents a partial import.

## Docker with persistent SQLite

Build the image and attach a named volume. Never keep the only database copy in the container's writable layer.

```powershell
docker build -t groundwork .
docker volume create groundwork-data
docker run -d --name groundwork -p 3000:3000 `
  -e SESSION_SECRET="replace-with-a-long-random-value" `
  -v groundwork-data:/app/data groundwork
```

For a bind mount, create a host directory writable by UID 1000 and mount it at `/app/data`. Keep the database, `-wal`, and `-shm` files together. For consistent backups, stop the container before copying the volume, or use SQLite's online backup command from a process that can access the database.

```powershell
docker stop groundwork
docker run --rm -v groundwork-data:/source -v ${PWD}:/backup alpine `
  tar czf /backup/groundwork-data.tgz -C /source .
docker start groundwork
```

The health endpoint is `GET /health`. The image runs as the non-root `node` user and handles `SIGINT`/`SIGTERM` with graceful HTTP and database shutdown.

## Security notes

Passwords use salted Node.js `scrypt`. Sessions are stored in SQLite with HTTP-only, same-site cookies. State-changing forms require CSRF tokens; Helmet sets response headers; authentication is rate-limited. All garden data queries are constrained through household membership, SQL values are parameterized, request sizes are limited, and server-side validation runs before writes.

Terminate TLS at a reverse proxy in production. Set `NODE_ENV=production`, use a strong unique `SESSION_SECRET`, restrict database filesystem permissions, and back up the persistent volume regularly.

## Tests

Domain tests cover frost-relative windows, southern seasons crossing calendar years, leap days, invalid dates, unknown maturity, succession schedules, recurring care, and yield variance. Supertest covers health, CSRF rejection, registration, authorized bed management, CSV export, and cross-household isolation.
