# Phase 10E: switching on the learning companion

Four stages. Each one starts only after the owner has said yes to that stage; a yes to one is not a yes to the next.

| Stage | What learners notice | Needs |
|---|---|---|
| A. Release, companion off | nothing new | approval of the [release plan](phase10-release-plan.md) |
| B. Check the release | nothing new | A without open problems |
| C. Pilot | the listed accounts get the tutor, coaching and the examiner | own approval, with the names |
| D. Whole family | everybody with AI access gets them | own approval, after the pilot |

Permission for chart data is a fifth decision. It is independent of C and D, and made per source.

## A. Release, companion off

The steps are in the release plan. Settings: `COMPANION_ENABLED=false`, `COMPANION_USERS=` (empty), `AI_TUTOR_ENABLED=false`, `AI_PRACTICE_VISUAL_LOCAL_ENABLED=false`,
`AI_ATLAS_VISUAL_CLOUD_ENABLED=false`. Published: the study notes and the 43 descriptions of Atlas maps and processes, no charts.

## B. Check the release

At least one day of normal use. All of these must hold:

* the smoke tests of the release plan pass; no service restarted by itself; no new kind of error in the logs;
* a writing and a speaking estimate asked for by a learner finish as before;
* spending in the portal equals the sum of production's own records and the entered outside expenses;
* the portal shows the companion as off and the package as readable.

## C. Pilot

1. In `.env` of both APIs: `COMPANION_ENABLED=true`, `COMPANION_USERS=<id>[,<id>]`; in the learner API also `AI_TUTOR_ENABLED=true`. Begin with the owner alone.
2. Restart the two APIs. The worker is not involved.
3. Check with a listed and an unlisted account. **An unlisted account keeps everything it has today and gets no tutor at all**, not even the earlier one, which is off today as well.
4. Tell the pilot learners what the pages say: questions about commercial textbooks and private notes are answered only by the model on this server, which usually takes 3 to 15 minutes.
   Ordinary questions go to Gemini only if the learner has allowed it.

What the real models needed once, in Phase 10E.1 (one run, not a guarantee):

| | Time | Cost |
|---|---|---|
| Tutor, Gemini | 4 to 11 seconds; the whole answer appears at once | about USD 0.004 |
| Tutor on this server, model loaded | about 3 minutes | – |
| Tutor on this server, model not loaded | 12 minutes, 7 of them loading | – |
| Tutor on this server, an assessment before it | 15 minutes | – |
| Writing, two reviewers | 15 to 17 minutes; two at once, 23 and 28 | USD 0.04 (Task 1) to 0.10 (Task 2 with a second look) |
| Speaking, one short part | 13 minutes beside an essay | USD 0.04 |

Watch for one week: waiting time of assessments while the tutor is used, answers without a source, stopped answers, spending per day.

**Off again at once:** `COMPANION_USERS=` or `COMPANION_ENABLED=false`, and restart the two APIs. Nothing is deleted. Conversations stay and are shown again later; saved speaking parts stay in Practice.

Stop the pilot if any of these happens: an answer shows text of an unanswered question or of an exam; a private conversation appears in a request to Gemini; an assessment waits more than
15 minutes because of a tutor answer; a day's spending reaches half of the daily limit through the tutor.

## D. Whole family

`COMPANION_USERS=*`. `AI_BETA_USERS` still decides who has AI at all, and suspended accounts stay out. Watch as in C for one more week.

## Chart data, per source

| Source | First step | Later, if wanted |
|---|---|---|
| Charts written by Atlas (52) | local reviewer | figures to Gemini, with a named approver and the learner's consent |
| Gapminder (48) | local reviewer | – |
| World Bank data (905) | local reviewer | – |
| 9 `EG.CFT.ACCS.ZS` | stay closed | – |

To open sources: stop the services, publish with the new `--charts` and a new authorization, set `AI_PRACTICE_VISUAL_LOCAL_ENABLED=true` for the worker, start. To close at once: set it to `false` and restart the worker.
Reports that already used a chart keep their text and their evidence record.

The comparison of a report with a chart is a check of figures, units and dates by a model, on a handful of benchmark answers so far. It is not a measured accuracy, and bands are not corrected by it.

## Not part of any stage

Automatic approval of exam papers, open registration, new models, other spending limits, Funnel for the portal, calibration of bands (the 20 provisional records stay held out).
Still open from earlier phases: recording on an iPhone, a test with a screen reader, a backup outside this host.
