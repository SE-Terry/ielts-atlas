# Phase 10A: AI learning companion and virtual Speaking examiner

Local development candidate. Off by default (`COMPANION_ENABLED`), not deployed. With the switch off the
tutor answers through the code of Phase 5 and every new route returns 503.

## What was reused

| Need | Existing part used as it is |
| --- | --- |
| Models, budget, accounting, concurrency | `packages/ai` (`metered`, `generateStructured`, provider limiters) |
| Search and source policy | `searchProfile`, `ai_source_policy`, `protectedRecords` |
| Speaking recordings, transcription, assessment | `practice`, `recordings`, `assessments`, the worker |
| Strict exams, approval gate, clock | `apps/api/src/exams` (no second exam engine) |
| Evidence, plan, competencies | `apps/api/src/learning` |
| Courses, textbooks, dictionary | published tables |

## Server (`apps/api/src/companion`)

| File | Purpose |
| --- | --- |
| `config.ts` | the switch and the timing limits |
| `guard.ts` | closes everything while a strict exam is `ready` or `in_progress` |
| `contexts.ts` | turns a reference (report, practice, question, exam, word, page, Workbook, interview, plan) into evidence, checking the owner every time |
| `eligibility.ts` | is a source allowed to leave this server |
| `retrieval.ts` | `RetrievalV1` in, `PassageV1[]` out; withholds notes about questions not yet handed in |
| `education.ts` | reads the Phase 10C package and says how precisely evidence is known |
| `prompt.ts` | builds one bounded request and numbers its sources |
| `engine.ts` | `decide()` and the one place that calls a model |
| `runner.ts` | writes an answer in the background: waiting, stopping, re-checking, storing |
| `events.ts` | `TutorEventV1` from the stored row |
| `quick.ts` | dictionary questions without a model |
| `coaching.ts`, `remediation.ts` | one next step from the learner's results; thresholds from the catalogue |
| `interviews.ts`, `speaking-coach.ts` | the practice examiner and the help for guided practice |

## One question, from start to finish

1. The browser sends a message with a `requestId`. The same id again returns the first answer; nothing is paid twice.
2. Session, access, quota and the exam guard are checked, then the record the conversation is about.
3. `decide()` picks **one** provider. Private records, material that may not leave the server and
   conversations the local model has answered in are always local. Without a local model there is no answer
   about them; it never falls back to the cloud.
4. The question is stored and answered in the background. A local answer waits for assessments first.
5. Just before each dispatch (a repair included) the account, consent, exam state, message state and
   every passage are checked again.
6. The reply must match its schema. Unknown citations and question links are removed. Only then is text stored.
7. The browser follows `TutorEventV1` over short streams, falls back to polling, and reads the stored conversation at the end.

**No real-time streaming is claimed.** The transport is real, but the text is sent only after the whole answer
has passed its checks. The page says that the answer appears at once. A real model has not been timed in this phase.

States: queued, preparing, starting the model, writing and checking, complete, failed (with a reason), stopped.
A stopped or failed answer can be tried again in the same place, at most three attempts. Every attempt counts
towards the day. A restarted server marks an unfinished answer as interrupted after 60 seconds.

## What an external provider may receive

Only with the learner's consent and mode: the question, the first (profile) line of the learner summary, at most
four of Gemini's own earlier answers (800 characters each), and cloud-eligible evidence. Never: earlier words of
the learner, local-only material, reports marked on this server only, or transcripts without the voice consent.
The companion sends no image to any provider.

## Exam integrity

`refuseDuringExam` runs in every route that returns help: asking, reading old answers, contexts, events, retry,
coaching, exam review and the practice examiner. It reads the database each time, so a second tab, browser or
conversation changes nothing. An open stream ends when an exam is prepared. Deleting a conversation and stopping an
answer stay possible. The strict Speaking exam is only linked to; its approval gate is unchanged.

## Virtual examiner

| Mode | Help | Questions shown | Run by |
| --- | --- | --- | --- |
| Guided | tips, phrases, `guided_coaching` modules, follow-up questions | all | `interviews.ts` over an ordinary practice |
| Mock interview | none | only the part reached | the same, stricter |
| Strict exam | none | approved material only | the existing exam engine |

The server keeps the place and the preparation minute, so a reload does not restart them. The microphone starts only
on a press. Nothing listens or reacts to the learner; follow-up questions say so.

**Voice:** the browser's speech synthesis, only with an English voice installed on the device (`localService`). No voice,
no sound: the question is always on the screen. No text is sent to a speech service.

## Coaching

One step, with its evidence and confidence. `standing` follows the thresholds of the Phase 10C catalogue: an *observation* is an
early sign, a *pattern* needs enough misses in at least two separate sessions, and AI comments count only when two reviewers
agree on the lowest criterion. The plan changes only when the learner presses "Add to my plan".

## Data

Migration `120_phase10a_companion.sql`, additive: columns on `tutor_conversations` and `tutor_messages`, tables
`speaking_interviews` and `coaching_decisions`. Rows are deleted with the learner. The portal shows counts and times
only.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `COMPANION_ENABLED` | off | the whole phase |
| `COMPANION_USERS` | none | who gets it: account ids, or `*`; an account that is not listed gets no tutor while the phase is on |
| `EDUCATION_PACKAGE_ROOT` | none | folder of the Phase 10C package; must match its manifest and the published catalogue |
| `COMPANION_SCRIPT_MS` | 0 | delay of scripted replies; test databases only |
