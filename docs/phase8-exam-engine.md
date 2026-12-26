# Exam engine

## Two levels

| | Test conditions (`exam`) | Practice (`practice`) |
|---|---|---|
| Material | Only revisions an editor approved | Any published material with complete structure |
| Timing | Test timing, on the server clock | Timed or untimed |
| Listening | Once, no controls | Normal player |
| Bands | Estimates, where the evidence allows | Never |
| Kinds | Full mock, one skill, combination | The same, plus one question type and a set chosen from results |

A mode is offered only when the generator can compose it at that moment, so the catalogue, the
study planner and the admin portal always agree.

## Composition

`generate.ts` is pure: the same request, seed, catalogue and learner history give the same exam.

1. **Complete papers first.** A Reading paper or Listening test is used whole, as its source printed it.
2. **Assembly second.** Three approved Reading passages covering questions 1–40, or four approved
   Listening parts, may form a paper. Listening assembly stays unavailable until each of Parts 1–4 has
   an approved recording with checked start and end.
3. Material the learner has not seen comes first, then the least recent. Writing avoids the visual
   types of recent exams and pairs tasks with different themes. Speaking uses one coherent scenario.
4. `check()` tests the result again, independently, and again when each section starts.

General Training material is never loaded into the pool. Listening and Speaking are shared by both modules.

The seed, catalogue version, component ids and digests are stored with the exam. A database trigger
refuses any later change. If a component is corrected or withdrawn before its section starts, the
section closes with an explanation; nothing is swapped in. Work already done stays.

## Sessions

* A started section is an ordinary `practices` row, so scoring, assessment and learning evidence
  are reused. `exams` and `exam_components` add only order, timing and progress.
* The deadline is set on the server at the start of a section. Closing the browser does not stop it.
  A timer in the API closes late sections with the last saved answers.
* Autosave carries a revision number. An older window gets a conflict and may load the newest answers.
  Answers typed offline stay on the device and are sent on reconnection.
* The heard position of a recording only moves forward. A reload continues from there.
* Creating with the same request id, submitting twice and asking twice for estimates have no second effect.

## Routes

`GET exams/modes` · `GET exams/waiting` · `GET|POST exams` · `GET exams/:id` · `POST exams/:id/sections/:n/start` ·
`PUT …/draft` · `POST …/submit` · `POST exams/:id/end` · `POST exams/:id/assess`.
All need a session and are limited to the owner.

## Private administration

`/exams` in the admin portal shows availability with reasons, counts, readiness problems, failed
compositions, attempts and scoring-job states. An owner approves or withdraws one revision at a
time; both are audited. Answers, recordings and reports are not shown.

## Study plan

The planner may add one optional mock in the exam-preparation stages: at least 14
days apart, 7 in the last month, never for a General Training plan. It uses no AI. New plans default
to Academic. An existing General Training choice changes only when the learner presses the switch.
