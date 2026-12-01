# Utility Watch

A self-hosted manual electricity, gas, and water meter ledger. Utility Watch records cumulative readings, distributes usage across calendar periods, estimates costs across tariff changes, and flags explainable spikes or possible water leaks without machine learning or utility APIs.

## Features

- Multiple isolated households with salted `scrypt` passwords and persistent SQLite sessions
- Electricity, gas, and water meters with rollover and replacement events
- Daily and monthly usage in the household's IANA timezone
- Cost calculation that splits reading intervals at tariff changes
- Configurable recent-average spike and consecutive-use water leak rules
- CSV import/export, canvas charts, and accessible HTML table fallbacks
- Parameterized SQL, transactions, migrations, indexes, CSRF checks, Helmet, and login rate limiting
- Health endpoint and graceful `SIGINT`/`SIGTERM` shutdown

## Run locally

Requires Node.js 20 or newer and a compiler toolchain if a prebuilt `better-sqlite3` binary is unavailable.

```sh
npm install
copy .env.example .env
npm run seed
npm start
```

Open <http://localhost:3000>. Seed credentials are `demo@example.com` / `DemoPassword123!`. Set a strong, random `SESSION_SECRET` before exposing the app.

Run tests with:

```sh
npm test
```

## Reading and alert semantics

Readings are cumulative and timestamped. A decrease is rejected unless that reading is marked `rollover` and the meter has a rollover value, or it is marked `replacement`. Replacement breaks continuity, so no usage is inferred between the old and new meters.

For irregular intervals, usage is assumed to occur uniformly between readings and is apportioned by elapsed real time into local days or months. This avoids inventing gaps but is still an estimate; the table and interface state this assumption. Daylight-saving boundaries use actual elapsed time.

The spike rule compares the newest daily estimate with the mean of up to `baseline days` preceding estimates. It triggers above the larger of the minimum-use floor and `average × multiplier`. The water leak rule triggers when every estimated day in the configured consecutive window exceeds the minimum-use floor. Missing days are not silently treated as zero because an interval spanning them is apportioned across them.

Tariff cost is apportioned at every tariff effective timestamp within a reading interval. Usage before the first known tariff has no estimated cost.

## CSV format

Exported and imported columns are:

```csv
recorded_at,value,event_type,note
2025-01-01T13:00:00Z,1234.5,normal,Manual check
```

`recorded_at` and `value` are required. `event_type` is `normal`, `rollover`, or `replacement` and defaults to `normal`. Imports are validated and committed atomically, up to 5,000 rows.

## Docker and persistent SQLite

```sh
docker build -t utility-watch .
docker run --name utility-watch -p 3000:3000 \
  -e SESSION_SECRET="replace-with-a-long-random-secret" \
  -v utility-watch-data:/data utility-watch
```

The `/data` volume is mandatory for durable deployment. Do not place the database on NFS or a filesystem with unreliable POSIX locking. Run one application container per SQLite database. Back up with SQLite's online backup command rather than copying an active WAL database:

```sh
sqlite3 /path/to/utility-watch.db ".backup '/backups/utility-watch-$(date +%F).db'"
```

Restore only while the application is stopped. Keep the database and its directory writable only by the application account, retain off-host backups, and test restoration periodically.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `DB_PATH` | `./data/utility-watch.db` | Persistent SQLite file |
| `SESSION_SECRET` | development fallback | Cookie signing secret; required in production |
| `NODE_ENV` | unset | Set to `production` for secure cookies |

When TLS terminates at a reverse proxy, serve the app only through HTTPS. The health endpoint is `GET /health`.