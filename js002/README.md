# Daymark Task Manager

A responsive task management interface built with semantic HTML, modular vanilla JavaScript, and CSS.

## Run locally

ES modules require the project to be served over HTTP:

```powershell
python -m http.server 4173
```

Open `http://localhost:4173`.

## Structure

```text
.
|-- index.html
|-- assets/
|   |-- css/
|   |   `-- styles.css
|   `-- js/
|       |-- app.js
|       |-- storage.js
|       `-- tasks.js
`-- README.md
```

- `app.js` coordinates authentication and dashboard interactions.
- `storage.js` isolates browser persistence.
- `tasks.js` owns task creation and rendering.
- `styles.css` contains the responsive visual system and accessibility states.

## Data note

This static implementation simulates authentication and stores users, sessions, and tasks in `localStorage`. Connect `storage.js` to a secure backend and use server-managed sessions before deploying with real user data.
