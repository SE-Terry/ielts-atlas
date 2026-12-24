# Phase 6D: Admin Portal security

The portal follows the principle of being private by placement and safe even if exposed. Tailnet placement keeps it away from the internet, but it never relies on placement: every API call is authorized on the backend.

## Controls

| Threat | Control | Where | Tested by |
|---|---|---|---|
| Public exposure by misconfiguration | Tailnet-only Serve on 9443, where Funnel cannot be used. The web `proxy.ts` and the API both refuse non-loopback, non-tailnet client addresses. | `apps/admin/proxy.ts`, `server.ts` | admin.test *refuses public client addresses even with a valid owner session*; manual curl probe (dev and `next start`) |
| Forged identity headers | No header grants identity: `Tailscale-User-*`, `X-Forwarded-User` and similar are ignored. `X-Forwarded-For` is trusted only from loopback, and Tailscale replaces client-sent values. | `server.ts` | admin.test *ignores forged identity headers* |
| Learner reaching admin | A separate auth instance, secret and cookie. The after-hook deletes any session for a non-owner or inactive user and audits it as `denied`. `owner()` re-checks role and status on every call. | `auth.ts`, `http.ts` | admin.test *refuses a learner at sign-in*; e2e *a learner cannot sign in* |
| Learner session token reused | An admin session must exist in `admin_sessions`. Learner tokens are signed with a different secret. | `http.ts` | admin.test *does not accept a learner session token* |
| CSRF | SameSite=Strict cookies, plus `Origin` = `ADMIN_ORIGIN` and `X-Atlas-Admin: 1` on every write (a custom header forces a CORS preflight). No CORS is enabled. | `http.ts`, auth route guard | admin.test *requires the portal origin and the admin header*; e2e *writes without the admin header are refused* |
| A stranger asks for an account | The request makes a learner with the status `pending`: no session (checked after the password, and by the trigger of migration 071), no other role or status (constraint), and only approve or decline ends it. At most 50 wait; 10 an hour per address. | `apps/api/src/sign-up.ts`, `users.ts`, migration 140 | sign-up.test; e2e `sign-up.spec` |
| Self-promotion | Learner Better Auth does not expose `role` or `status`. Admin schemas are strict. Only an owner can change a role. | `users.ts` | admin.test *refuses learner self-promotion through unknown fields* |
| Losing the last owner | `guardLastOwner` on demote, disable, archive and delete. Owners cannot demote or disable themselves. | `users.ts` | admin.test *protects the last active owner*; e2e *the last owner cannot be demoted* |
| Default or hard-coded credentials | None exist. `pnpm admin:owner` promotes an existing account once and refuses if an active owner exists. Temporary passwords are random, shown once and stored only as hashes. | `scripts/admin-owner.ts`, `users.ts` | admin.test *creates a learner with a one-time password…* |
| Brute force | Admin sign-in is limited to 5 attempts per minute per client, on top of the learner lockout logic. | `auth.ts` | observed while writing the e2e suite (it now signs in once) |
| Sensitive logging | `sanitize()` redacts keys matching pass/token/secret/key/cookie/essay/transcript/body. The audit stores summaries, never request bodies. AI errors pass through `redact()`, which strips API keys, URLs and addresses. | `auth.ts`, `ai.ts` | admin.test *redacts credentials…*, temp-password audit check |
| Path traversal and symlink escape | Upload names pass `safeName()` (no folders, no leading dots) and an extension allow-list. Staging paths are resolved under a `realpath` root and staged symlinks are refused. Media is served only for known hashes, with a realpath check under `TEXTBOOK_ROOT`. | `imports.ts`, `textbooks.ts` | admin.test upload and media tests |
| Arbitrary command execution | None. The only child processes are the textbook intake (fixed argv, no shell, minimal env), `systemctl --user is-active` and `show` for a fixed unit list, `du`, and `nvidia-smi` with a fixed query. | `imports.ts`, `system.ts` | code review |
| Large uploads exhausting disk | Per-import cap (12 GB), free-space reserve (20 GB), chunks of at most 64 MB, streamed to disk. | `imports.ts` | upload probe (16 MB chunk) |
| Tampering with history | `admin_audit` is append-only by trigger. Catalogue, course and metadata changes are versioned. | migration 070 | admin.test *keeps the audit log append-only* |
| Raw internal services | The portal never exposes llama-swap, Whisper or Postgres. Health probes are server-side and return only up/down, latency and model names. No credentials are returned. | `ai.ts`, `system.ts` | admin.test AI redaction test; review |

## Not in scope, by design

There is no web terminal, no service restarts, no systemd, Proxmox, firewall or Tailscale administration, no file browser, no backup download or restore, and no editing of AI budgets or the AI allowlist (those stay in `.env.ai`). The worker pause uses the same flag file as `scripts/ai-control.ts`.

## Residual risks

- A process running as the same Unix user on this host can reach 127.0.0.1:3201 and set `X-Forwarded-For`. It still needs an owner session. Host compromise is out of scope.
- Tailnet devices are trusted at the network layer. Every tailnet member still needs an owner account. Tailnet membership does not grant admin rights.
- Admin sessions are not bound to a device. Owners can end other sessions from Settings.
