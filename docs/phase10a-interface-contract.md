# Phase 10A interface contract

Shared types are used, not copied:

| Contract | Source | Version |
| --- | --- | --- |
| `@atlas/contracts/ai` | cherry-picked `54727237` (Phase 10B); identical in final `622d1a2` | v1 |
| `@atlas/contracts/education` | file taken unchanged from `0279ab4` (Phase 10C) | `10c.v1` |

`packages/contracts/index.ts` carries the same `disclosure` line as final 10B. `packages/contracts/companion.ts` holds what belongs to 10A only.

## Routes added

| Route | Notes |
| --- | --- |
| `POST tutor/messages` | adds `requestId` (UUID, idempotent for each learner) and `context` |
| `PUT tutor/conversations/:id` | rename; set or remove the record |
| `POST tutor/conversations/:id/cancel` | body `{}`, returns `{id}`, 404 when nothing is pending (as in 10B) |
| `POST tutor/messages/:id/retry` | failed or stopped answers only |
| `POST tutor/context` | label of a record, and for one question its study note |
| `GET tutor/messages/:id/events?after=<seq>` | server-sent `TutorEventV1` |
| `GET tutor/status` | adds `companion`, `exam`, `route`, `waiting`, `remaining` |
| `GET coaching`, `GET coaching/exams/:id`, `POST coaching/decisions` | |
| `GET speaking/examiner`, `POST speaking/interviews`, `GET .../:id`, `POST .../:id/move`, `POST .../:id/end` | |
| `GET /ai/companion` (portal) | counts, times, package version; no content |

409 means closed by an exam (or a conflict), 503 means switched off or no suitable model, 429 means the daily limit.

## Events

`queued` is 0, `generating` 1, `delta` from 2, then `complete`. `failed` and `cancelled` follow the last event received. Failure reasons:
`exam_active`, `context_gone` → `restricted`; `budget` → `quota`; `invalid_output` → `invalid_output`; everything else → `unavailable`.
A stream may end without a last event: connect again with `after`. Clients take an event only if it is the next one of that message.
`delta` never holds unchecked text or JSON fragments.

## Assessment evidence (`DisclosureV1`)

`apps/web/lib/evidence.ts` is the only place with these words; `components/ai/evidence.tsx` shows them.

| Recorded | Shown |
| --- | --- |
| `image` received | was sent the original picture |
| `structured` received | was given data about the picture as text; it did not see the picture |
| neither, `unavailable` / `withheld` | text only, and which of the two |
| `uncertain`, or `canVerifyVisual` false | could not rely on it; check your figures |
| `partial`, `disagreement`, `pronunciationLimited` | one sentence each |
| no `disclosure` | "was not recorded for this report" (Academic Task 1) |

**Extensions.** Additional fields are ignored. An unknown `visual` or `received` value is shown as "not clear" and never as seen or checked, so the
planned visual evidence schema can grow without a change here. The enum values must be added in `ai.ts`, because the
API and the browser validate the response with that schema. `originalAvailable` alone is never shown as received.
`ClaimV1` items from the independent reviews route appear as one reviewer's opinions.

## Educational evidence (`educationalEvidenceV1`)

| Method | Label | Quotation |
| --- | --- | --- |
| `exact_*_match` | Sentence found / Found in the transcript | yes |
| `lexical_*_alignment` | Closest sentence, check it yourself | yes |
| `absent_not_given` | Not stated in the passage | nearest sentence, "does not settle the statement" |
| `section_level_only` | Exact place not known | never |

A quotation is shown only if it is really in the published text of that question; otherwise the record is treated as section-level.
Character positions are not passed on: section-level records contain them too. Listening notes always say that the time in the
recording is not known. Notes with `humanVerified: false` say that no person has checked them. Notes are released only for a practice the
learner has handed in. `held_out_never_runtime` and `held_out_benchmark_only` records are dropped on loading.

## Seams for Phase 10D

| Seam in 10A | Replaced by or joined to |
| --- | --- |
| `engine.ts` `decide()` | `decide("tutor", …)` in 10B `packages/ai/routing.ts` |
| `engine.ts` `guarded()` | `metered(…, { authorize })` in 10B |
| `retrieval.ts` `retrieve()` | `retrieveTutor()` in 10B, after its list of kinds is extended |
| `tutor_messages.request` | also written to `ai_tutor_requests` |
| `education.ts` | stays; `EDUCATION_PACKAGE_ROOT` points to the 10C package |
