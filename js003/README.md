# Taskflow

A responsive, dependency-light task manager built with semantic HTML, modular CSS, and native JavaScript modules. Data and mocked sessions persist in browser `localStorage`.

## Run locally

Serve the project root with any static HTTP server. For example:

```powershell
npx serve .
```

Opening the app over HTTP is recommended because it uses JavaScript modules.

## Demo accounts

| Role  | Email                | Password   |
| ----- | -------------------- | ---------- |
| Admin | `admin@taskflow.dev` | `admin123` |
| User  | `user@taskflow.dev`  | `user123`  |

Newly registered accounts receive the `user` role. Admins can edit or delete every task; users can only modify tasks they own. These controls are enforced in the task data layer as well as reflected in the interface.

## Structure

```text
.
├── index.html
├── assets/
│   ├── css/
│   │   └── styles.css
│   └── js/
│       ├── app.js
│       ├── auth.js
│       ├── storage.js
│       └── tasks.js
└── README.md
```

> Password values are intentionally plain mocked strings for this browser-only prototype. Production authentication must run on a server with a proven password hashing implementation and server-side authorization.
