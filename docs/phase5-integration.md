# Phase 5 integration notes (AI assistance)

Phase 5 is expected to add AI assistance (for example Writing and Speaking feedback) using models that already run on the owner's machine. Nothing in Phase 4 calls a model. These notes fix the boundaries the integration must keep. The concrete inventory of the machine (hardware, servers, models) is kept out of this public repository, in the git-ignored `reports/phase5-ai-infrastructure.md`.

## How to connect

- Talk to a local **OpenAI-compatible endpoint** (`/v1/chat/completions`, `/v1/models`) from the **API only**, never from the browser. Configure it with new API environment variables (for example `AI_BASE_URL`, `AI_MODEL`), read once at start-up and absent by default: with no endpoint the feature is off and the UI says so.
- Requests stay on loopback or the tailnet. No learner text leaves the machine, and nothing is sent to a hosted AI service without a separate decision.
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
