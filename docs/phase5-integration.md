# Phase 5 integration notes (AI assistance)

Phase 5 is expected to add AI assistance (for example Writing and Speaking feedback) using models that already run on the owner's machine. Nothing in Phase 4 calls a model. These notes fix the boundaries the integration must keep. The concrete inventory of the machine (hardware, servers, models) is kept out of this public repository, in the git-ignored `reports/phase5-ai-infrastructure.md`.

## Deployment context

IELTS Atlas is an **internet-accessible, invitation-only learning platform** (decision of 2026-12-17, superseding the earlier tailnet-only requirement). The Vercel front door is the public entry point and reaches the server through Tailscale Funnel on port 8443; tailnet devices may use the ts.net URL directly. See [deployment](tailnet-access.md). For Phase 5 this means:

- Every AI feature is reachable from the internet through the same front door, so it must sit behind application sign-in like everything else: no AI route without a session, no AI result for another account.
- The model servers stay private. llama-swap, Open WebUI, the assessment worker, model management endpoints and the database must never be routed through Funnel or Vercel, given their own Serve or Funnel route, or proxied by the web server. The browser talks only to the Atlas API, which calls the model server on loopback.
- Treat AI routes as expensive: give them their own per-account and per-client limits (on top of the existing request throttle, which keys on the trusted client address from `apps/web/lib/guard.ts`), a queue with a per-account cap, and input size limits.
- Keep public registration disabled; access remains by operator-created account.

## How to connect

- Talk to a local **OpenAI-compatible endpoint** (`/v1/chat/completions`, `/v1/models`) from the **API only**, never from the browser. Configure it with new API environment variables (for example `AI_BASE_URL`, `AI_MODEL`), read once at start-up and absent by default: with no endpoint the feature is off and the UI says so.
- Model requests stay on loopback. No learner text leaves the machine, and nothing is sent to a hosted AI service without a separate decision.
- Model servers on the machine load models on demand and may take many seconds to start a model. Run assessments as background jobs with a status the UI polls, never inside a request with a short timeout, and allow one job at a time per model.

## Records and isolation

- Store each assessment as a learner-owned row (owner account id, session id, model id and version, prompt version, created time, status, result JSON). Filter every query on the session's account and return 404 for anyone else's id, as the existing learner tables do.
- Add the new table to the isolation test in `apps/api/test/http.test.ts`, to the learner-table list in `scripts/e2e-db.sh`, and check the nightly backup restores it (`deploy/restore-check.sh` compares every table).
- Keep an assessment separate from the submission it judges: the submission stays exactly as written, and a re-run creates a new assessment.

## Honesty rules carried over from Phase 4

- Label AI feedback as machine-generated and unofficial. Never present a number as an IELTS band score unless the product owner approves wording that makes the estimate's nature clear.
- Ground feedback in the official band descriptors in the library, and quote the learner's own text when pointing at an issue.
- Reading and Listening keep their answer-key scoring; AI is not used to mark objective answers.

## Speech

Speaking is text-only today. Speech recognition would need a recording UI, explicit consent, local transcription, and a decision about how long audio is kept. Treat it as a separate step after text feedback works.

## Security checklist for any Phase 5 route

- Requires a session (the session-required test in `apps/api/test/http.test.ts` covers every route in the OpenAPI document automatically).
- Owner filter on every query; another account's id returns 404; added to the isolation test.
- Rate-limited per account and per client address; long jobs queued, never run inline.
- Model server URL comes from API configuration only; never from the request, so no request can point the API at another host or port.
- Prompts and outputs are stored only as learner-owned rows and are covered by the nightly backup and the restore check.
