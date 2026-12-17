# Architecture

```
Browser (tailnet device, or the internet when Funnel is on)
   │  HTTPS
Tailscale Serve/Funnel  https://<machine>.<tailnet>.ts.net:8443
   │  http://127.0.0.1:3000
Next.js web server (atlas-web)
   │  pages, plus same-origin forwarding of /api/v1/* and /api/auth/*
   │  http://127.0.0.1:3100
NestJS API (atlas-api) ── Better Auth sessions, Zod contracts, scoring, FSRS, asset delivery
   │  127.0.0.1:55437
PostgreSQL 17 (Docker, named volume)           local asset files (read by the API only)
```

- One origin for everything the browser sees, so session cookies are first-party and `SameSite=Lax`, and there is no CORS.
- Only Tailscale listens beyond this machine. The web server, API and database bind to 127.0.0.1.
- The web server's proxy (`apps/web/proxy.ts`) classifies each request by the address Tailscale puts in `X-Forwarded-For` (public Funnel visitors all share this machine's tailnet address), throttles it, and passes the result to the API as `x-atlas-client-ip`. The API accepts that header only from loopback and drops `X-Real-IP`. Details: [tailnet access](tailnet-access.md#protection-when-public).
- Better Auth uses a static base URL (the tailnet HTTPS origin), so cookies carry the `__Secure-` prefix. Origin checks for mutations and sign-in accept only `ALLOWED_ORIGINS`.
- The web server holds no secrets and no database access. Server-side layouts call the API with the incoming cookie, only to confirm the session.
- The catalogue is a published, versioned import. Learner data (sessions, submissions, drafts, cards, reviews, bookmarks, preferences) lives in learner-owned tables keyed by account.

Packages: `packages/contracts` (Zod schemas shared by API and web), `packages/database` (Drizzle, Better Auth, provisioning, migrations), `packages/dataset-importer`, `apps/api`, `apps/web`.
