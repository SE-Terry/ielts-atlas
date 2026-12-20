# Phase 6D: Admin Portal architecture

The Admin Portal is a private, owner-only tool for running IELTS Atlas: accounts, textbooks and audio, the question bank, courses and Workbook content, uploads, AI operations, system health and the audit log. It is a separate application from the learner app. It is reachable only from this machine and the private tailnet, and it is never part of the Vercel front door or the public Funnel.

## Pieces

| Piece | Where | Listens | Notes |
|---|---|---|---|
| Admin web | `apps/admin` (Next 16, React 19, Tailwind 4, TanStack Query) | 127.0.0.1:3200 | Client-rendered screens. `/api/admin/*` is rewritten to the admin API. `proxy.ts` refuses public client addresses. |
| Admin API | `apps/api/src/admin/*` (plain Express, built to `apps/api/dist/admin.js`) | 127.0.0.1:3201 | A separate process from the learner API (3100). It shares the database and the `packages/*` code. |
| Admin auth | `apps/api/src/admin/auth.ts` | inside the admin API | A second Better Auth instance at `/api/admin/auth`. It has its own secret (`ADMIN_AUTH_SECRET`), cookie prefix `atlas-admin`, SameSite=Strict, 8-hour sessions without sliding refresh, sign-up disabled, and only sign-in, sign-out and get-session enabled. |
| Database | the existing PostgreSQL | 127.0.0.1:55437 (production) | Migration `070_phase6d_admin.sql` adds roles, statuses and the admin tables. |
| Textbook intake | `src/ielts_kb/acquisition/textbooks.py` (`ielts-kb textbooks import`) | child process | Started by the admin API with fixed arguments at nice 10, one job at a time. |
| Tailnet access | Tailscale Serve, **tailnet only**, port 9443 → 127.0.0.1:3200 | (proposal) | See `phase6d-tailnet-deployment.md`. Funnel only allows ports 443, 8443 and 10000, so 9443 cannot be made public even by mistake. |

The learner API (`apps/api/src/app.ts`, `routes.ts`) imports nothing from `apps/api/src/admin`. `apps/edge` (the only folder Vercel builds) does not depend on `@atlas/admin`. The integration test *keeps admin code out of the learner API and the public edge* enforces both.

## Request path

```
tailnet browser ─► Tailscale Serve :9443 ─► admin web 127.0.0.1:3200 ─► (rewrite) admin API 127.0.0.1:3201 ─► PostgreSQL
                   (sets X-Forwarded-For)   proxy.ts: tailnet/loopback only   address rule, session, owner check,
                                                                              origin + X-Atlas-Admin on writes,
                                                                              zod validation, audit
```

Every admin API route goes through `handle()` in `http.ts`. Before a route runs:

1. **Network rule.** The client address is the rightmost non-loopback `X-Forwarded-For` entry, and that header is trusted only when the request comes from loopback. A public address gets 403.
2. **Session.** The request needs a session from the *admin* Better Auth instance that also has a row in `admin_sessions`. A learner session token is not accepted.
3. **Owner.** `user.role = 'owner'` and `user.status = 'active'`, read from the database on every request.
4. **Writes.** Non-GET requests need `Origin` = `ADMIN_ORIGIN` and the header `X-Atlas-Admin: 1`.
5. **Input.** Params and body are checked with strict zod schemas. Unknown fields are rejected.
6. **Response and audit.** Responses carry `Cache-Control: no-store` and an `X-Request-Id`. Writes are recorded in `admin_audit`.

## Data model (migration 070)

| Table or column | Purpose |
|---|---|
| `"user".role` (`owner`/`learner`), `status` (`active`/`disabled`/`archived`), `status_changed` | Roles and access. The learner sign-in also refuses non-active accounts (`refuseInactive` in `packages/database`). |
| `admin_sessions` | Marks the sessions created by the admin auth instance. Cascades with `session`. |
| `admin_audit` | Append-only log. A trigger refuses UPDATE and DELETE. |
| `admin_revisions` | Before and after snapshots of textbook and resource metadata edits. |
| `catalog_edits`, `catalog_revisions` | Question-bank edits collected and then published as a new catalogue version. |
| `admin_audio_mappings` | Page-to-recording mappings with state, evidence and history. Only `verified` rows feed `linkedAudio`. |
| `admin_imports` | Upload and import jobs: files, intake result, review decisions, status. |

## Design

The portal reuses the Passport tokens. `apps/admin/app/globals.css` imports `apps/web/app/globals.css`, so there is one colour system and light and dark themes come for free. The density follows the Operate mode: compact tables, 14 px body text, controls of 36 px or more (44 px on coarse pointers), label-step uppercase column headers, a cover-coloured sidebar and plain status pills. Everything is functional; there are no placeholder screens.
