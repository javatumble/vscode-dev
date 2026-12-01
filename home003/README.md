# Hearthwork

A fast household chore rotation board built with Node.js, Express, SQLite, EJS, vanilla CSS/JavaScript, Jest, and Supertest. Adults configure and generate rotations; household members complete, skip, and swap their own work.

## Features

- Deterministic weekly scheduling with a caller-provided seed
- Age, explicit eligibility, availability, preferred-day, points, and history inputs
- Adult-only generation, chore creation, and manual overrides
- Member completion, reason-required skips, swap requests, streaks, and audit history
- Household-scoped reads and writes, CSRF tokens, Helmet headers, secure sessions, validation, and login rate limiting
- Keyboard and touch-friendly controls with no drag interaction
- Responsive shared-device UI and a landscape print view
- Ordered migrations, indexes, seed data, health endpoint, and persistent container storage

## Fairness Rules

The pure service is in `src/services/scheduler.js`. It does no I/O and never reads time or global randomness.

1. Chores are considered from highest to lowest points, so difficult work is balanced first.
2. A member is eligible only when their age, availability, the chore's preferred day, and any explicit allow-list all match.
3. For each chore, the eligible member with the lowest current weekly points is chosen.
4. When workloads tie, a member who did not recently receive that chore is preferred.
5. Remaining ties are ordered by a stable hash of the seed, chore ID, and member ID.
6. The selected chore's points are immediately added to that member's projected load before the next chore is considered.
7. Chores with no eligible member remain unassigned. Empty inputs return an empty rotation.

The same normalized inputs and seed always produce the same output. Manual overrides are deliberately allowed to bypass the automatic choice and are recorded in the audit log.

## Local Setup

Requires Node.js 20 or newer.

```powershell
npm install
npm run migrate
npm run seed
npm test
npm start
```

Open `http://localhost:3000`. Demo credentials are `alex@example.com` / `demo-password`.

For development, `npm run dev` uses Node's watch mode. Set `DATABASE_PATH` to use another SQLite file. In production, set a long random `SESSION_SECRET`; startup fails when it is missing.

## Tests

```powershell
npm test
```

Scheduler unit tests cover empty households, age ineligibility, uneven starting workloads, repeat avoidance, and seeded ties. Supertest integration tests cover the health endpoint, Helmet, CSRF rejection, login, household isolation, generation, roles, and assignment ownership.

## Docker And Persistent Storage

Build and run with a named volume mounted at `/app/data`:

```powershell
docker build -t hearthwork .
docker volume create hearthwork-data
docker run --name hearthwork -p 3000:3000 `
  -e SESSION_SECRET="replace-with-a-long-random-value" `
  -v hearthwork-data:/app/data `
  hearthwork
```

The container runs migrations on every start and stores both application data and sessions in `/app/data/chores.db`. Seed a new deployment once with:

```powershell
docker exec hearthwork npm run seed
```

Back up the named volume or the SQLite database file while the container is stopped. The health probe is `GET /health`.

## Security Notes

Deploy behind HTTPS so the production session cookie is sent securely. The default container assumes one reverse proxy; set forwarding headers correctly. Seed credentials are for demonstration only and should be replaced before real use.
