# Architecture

```
Visitor ──HTTPS──> Vercel front door <project>.vercel.app (apps/edge: signs the visitor's address)
                      │  HTTPS over the internet
Tailnet device ──HTTPS──┤
                      ▼
Tailscale Funnel  https://<machine>.<tailnet>.ts.net:8443  (direct internet requests without a signature are redirected to the front door)
   │  http://127.0.0.1:3000
Next.js web server (atlas-web)
   │  pages, plus same-origin forwarding of /api/v1/* and /api/auth/* (proxy.ts, API_INTERNAL_URL at runtime)
   │  http://127.0.0.1:3100
NestJS API (atlas-api) ── Better Auth sessions, Zod contracts, scoring, FSRS, asset delivery
   │  127.0.0.1:55437
PostgreSQL 17 (Docker, named volume)           local asset files (read by the API only)
```

- One origin for everything the browser sees, so session cookies are first-party and `SameSite=Lax`, and there is no CORS.
- IELTS Atlas is an internet-accessible platform for people the owner has approved: the Vercel front door is the public entry point, Funnel carries its traffic, and only Tailscale listens beyond this machine. The web server, API and database bind to 127.0.0.1. Public registration is disabled.
- The web server's proxy (`apps/web/proxy.ts`) classifies each request by the address Tailscale writes into `X-Forwarded-For`: loopback or this machine, a tailnet device, or internet traffic through Funnel. Internet traffic with a valid signed `x-atlas-edge` header from the Vercel front door uses the signed visitor address; without one it is redirected to the front door. The proxy throttles, then passes the client address to the API as `x-atlas-client-ip`. The API accepts that header only from loopback and drops `X-Real-IP`. Details: [deployment](tailnet-access.md#how-traffic-is-told-apart).
- Better Auth uses a static base URL (the tailnet HTTPS origin), so cookies carry the `__Secure-` prefix. Origin checks for mutations and sign-in accept only `ALLOWED_ORIGINS`.
- The web server holds no secrets and no database access. Server-side layouts call the API with the incoming cookie, only to confirm the session.
- The catalogue is a published, versioned import. Learner data (sessions, submissions, drafts, cards, reviews, bookmarks, preferences) lives in learner-owned tables keyed by account.

Packages: `packages/contracts` (Zod schemas shared by API and web), `packages/database` (Drizzle, Better Auth, provisioning, migrations), `packages/dataset-importer`, `apps/api`, `apps/web`.

## Learner data isolation

Every learner-owned row (practice sessions and their submissions, drafts, word cards, reviews, bookmarks, profiles) carries the owner's account id, and every query filters on the session's account. Another learner's id returns 404, never 403, so ids cannot be probed. `apps/api/test/http.test.ts` checks this across all kinds of learner data and checks that every route except health requires a session. Any new learner-owned table, including future AI assessment records, must follow the same rule and be added to that test and to the learner table list in `scripts/e2e-db.sh`.

## AI assessment (Phases 5–5.2)

`apps/worker` (systemd `atlas-assessment-worker`) runs jobs from a PostgreSQL queue
(`assessment_jobs`, `assessment_runs`, leases, `FOR UPDATE SKIP LOCKED`). Providers and their
global concurrency: `gemini` (Google, 2), `local` (llama-swap Qwen, 1), `stt` (whisper.cpp on the
CPU, 1). Writing: two independent reviews → optional cross-review → consolidation. Speaking:
transcription and the Gemini audio review start together; the local review waits for the
transcript; consolidation is deterministic. Runs are claimed first-come first-served, so no skill
can starve another. Details: `docs/assessment-pipeline.md`, `docs/speech-processing.md`.
