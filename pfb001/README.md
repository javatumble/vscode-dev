# Ledgerly

A private, local-first dashboard for financial accounts, recurring bills, daily expenses, and spending reports.

## Run

Requirements: Node.js 22 or newer.

```powershell
npm install
npm start
```

Open `http://127.0.0.1:3000`. On first launch, create the single local user with a master password of at least 12 characters.

## Security and data

- The server binds to localhost only.
- Passwords are hashed with Node's `crypto.scrypt`.
- Saved usernames, passwords, and login notes use AES-256-GCM authenticated encryption.
- Sessions are stored as SHA-256 token hashes and expire after 12 hours.
- Every state-changing authenticated request requires a session-bound CSRF token.
- Credential pages use `Cache-Control: no-store`.
- Account and bill links are limited to HTTP(S).

Application data lives in `data/finance.db`. The generated `data/.secret` file is the encryption key material. Back up both files together; encrypted login details cannot be recovered if `.secret` is lost. Set `APP_SECRET` before the first launch to manage the encryption secret externally instead.

This application is a personal organizer, not a bank integration or password manager. Keep the computer account and backups protected, and do not expose the server directly to a network or the internet.

## Test

```powershell
npm test
```

The integration suite uses Node's built-in `fetch` against ephemeral Express servers and SQLite databases.
