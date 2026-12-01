# TaskFlow

A responsive vanilla JavaScript task manager with a production-oriented Express and MongoDB API.

## Structure

```text
frontend/
  index.html
  css/style.css
  js/app.js          # Phase 2 fetch/JWT client
  js/app.local.js    # Phase 1 localStorage client
backend/
  src/config/
  src/controllers/
  src/middleware/
  src/models/
  src/routes/
  src/utils/
```

## Phase 1: localStorage mode

Serve `frontend` with any static HTTP server and open `http://localhost:5500/?mode=local`. Seeded mock accounts are:

| Role  | Email                  | Password   |
| ----- | ---------------------- | ---------- |
| Admin | `admin@taskflow.local` | `admin123` |
| User  | `user@taskflow.local`  | `user1234` |

Mock password strings are intentionally unsuitable for production. New registrations always receive the `user` role. Admins can update or delete any local task; users only receive controls for tasks they own.

## Phase 2: API mode

1. Copy `backend/.env.example` to `backend/.env` and replace `JWT_SECRET` with a random value of at least 32 characters.
2. Start MongoDB locally or replace `MONGODB_URI` with an accessible MongoDB connection string.
3. Run `npm install` and `npm run dev` from `backend`.
4. Serve `frontend` at the origin specified by `CLIENT_ORIGIN` (default: `http://localhost:5500`).

The final `frontend/js/app.js` stores its JWT in `sessionStorage` and sends it as a bearer token. All task routes are protected. User queries are scoped to their MongoDB user ID, while admins can read and modify all tasks. Public registration cannot assign the admin role; promote trusted accounts directly through an administrative database workflow.

### API endpoints

| Method             | Endpoint                | Access                                |
| ------------------ | ----------------------- | ------------------------------------- |
| GET                | `/api/v1/health`        | Public                                |
| POST               | `/api/v1/auth/register` | Public                                |
| POST               | `/api/v1/auth/login`    | Public                                |
| GET                | `/api/v1/auth/me`       | Authenticated                         |
| GET, POST          | `/api/v1/tasks`         | Authenticated, owner-scoped for users |
| GET, PATCH, DELETE | `/api/v1/tasks/:id`     | Owner or admin                        |

Run `npm run check` from `backend` to lint server code.
