# Household Ledger

A manual household bill calendar and cash-flow forecaster built with Node.js, Express, SQLite, EJS, and vanilla CSS/JavaScript. It tracks recurring and variable bills, income, autopay, payment history, categories, members, configurable expense splits, and a rolling 90-day forecast. It does not connect to banks.

## Features

- Monthly date, last-day-of-month, weekly, and one-time recurrence rules
- Per-occurrence skip/replacement support in the recurrence engine
- Integer minor-unit money storage and deterministic split allocation
- Transactional payment recording, member balance updates, and append-only audit events
- Household-scoped data access, scrypt passwords, secure sessions, CSRF protection, Helmet, auth rate limiting, and validation
- Upcoming, overdue, monthly totals, balances, 90-day calendar, printable report, CSV import/export
- SQLite migrations, indexes, demo seed, health endpoint, tests, and graceful shutdown

## Local setup

Requires Node.js 20 or newer.

```bash
npm install
copy .env.example .env
npm run migrate
npm run seed
npm start
```

Open `http://localhost:3000`. The optional demo login is `demo@example.com` / `demo-household`. Set a long random `SESSION_SECRET` outside local development. Environment files are not loaded automatically; provide values through your shell, process manager, or container platform.

If the configured npm mirror lacks a package, install from the public registry:

```bash
npm install --registry=https://registry.npmjs.org/
```

## CSV format

Import accepts pasted CSV with these headers:

```csv
name,kind,amount_minor,recurrence,start_date,autopay,variable
Water,bill,4875,monthly,2026-11-08,true,true
Bonus,income,50000,once,2026-12-15,false,false
```

`kind` is `bill` or `income`; recurrence is `monthly`, `last_day`, `weekly`, or `once`. `amount_minor` is an integer, such as `4875` for $48.75. Imports are atomic: one invalid row rejects the whole import.

## Tests

```bash
npm test
```

The suite covers money parsing/allocation, recurrence edge cases and exceptions, transactional payment/audit behavior, CSRF enforcement, authentication, and household isolation.

## Docker

```bash
docker build -t household-ledger .
docker run --rm -p 3000:3000 -e SESSION_SECRET="replace-with-a-long-random-secret" -v household-data:/data household-ledger
```

Use a persistent volume mounted at `/data`; both the application database and session database live there. Back up the volume regularly. Before copying a live database, use SQLite's backup command or stop the container so the database and WAL files remain consistent.

## Low-cost deployment

A small single-instance container or VM with a persistent disk is the intended deployment model. SQLite is not suitable for an ephemeral filesystem or multiple independently writing replicas. Mount durable storage at `/data`, keep one application instance, terminate TLS at the platform proxy, set `TRUST_PROXY=1`, configure `SESSION_SECRET`, and monitor `GET /health`. Platforms that offer a persistent volume on an inexpensive service tier work well; verify that the volume survives redeploys and is included in backups.

For graceful deploys, send `SIGTERM`. The server stops accepting connections, drains active requests, closes SQLite, and exits. Migrations run automatically at startup and can also be run with `npm run migrate`.

## Data and audit behavior

Payments are inserted, never overwritten by the application. Recording a payment inserts the payment, allocates its exact minor units across configured member shares, updates balances, and appends an audit event in one SQLite transaction. Entry/member/split creation also emits audit events. There are deliberately no destructive payment-history routes.
