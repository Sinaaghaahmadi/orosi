# Orosi panel

Mobile-first PWA for residents, board, manager and accountant. On a desktop it stays a phone-width column standing in the dark room; on a phone it is the screen. Served at `/app` (basePath) behind nginx; talks to the API at `/api` with an httpOnly session cookie.

```bash
pnpm dev     # http://localhost:3002/app  (API at http://localhost:3001/api)
```

Screens: sign-in (OTP) · home · statements · statement detail · building finance (funds, year lattice, report, owner-audience ledger) · console (approvals inbox, units, monthly close & publish) · help · offline.
The service worker caches shell assets only and never `/api/*`.
