# Phase 10E: switching on the learning companion

**Done on 2026-12-23 for every active learner**, existing and future. The owner decided to leave out the pilot: this is a private application for one family. What everybody has now is in
[AI features and who has them](ai-capabilities.md).

| Step | When |
|---|---|
| Release `616e79a`, companion off | 2026-12-23 |
| Release `5bebf93`: the 43 descriptions wait for their switch | 2026-12-23 |
| Release `77a6440`: one rule for every learner; the consent names tutor questions | 2026-12-23 |
| Release `bd9738e`: signing in before the page has loaded no longer puts the password into the address | 2026-12-23 |
| Companion on for everybody | 2026-12-23 |
| Release `f22c944`: ten sign-ins from one address in five minutes instead of ten; then 30 minutes of observation | 2026-12-23 |

## Settings

In `.env` of both APIs `COMPANION_ENABLED=true`, `COMPANION_USERS=*`; in `.env.ai` `AI_BETA_USERS=*`, `AI_TUTOR_ENABLED=true`, `AI_PRACTICE_VISUAL_LOCAL_ENABLED=true`. `AI_ATLAS_VISUAL_CLOUD_ENABLED` stayed `false` until 2026-12-26 (see "Pictures" below).
With `*` in both lists a new account needs no change here and no restart. Do not put account ids into them again: a list of ids would leave out every later account.

## Off again

Set the switch, then `systemctl --user restart atlas-api atlas-admin-api atlas-assessment-worker`. A few seconds; the web pages stay up. Set it back and restart to switch on again. Nothing is deleted: conversations, reports and
saved speaking parts stay.

| To stop | Set | What still works |
|---|---|---|
| the tutor | `AI_TUTOR_ENABLED=false` | coaching, examiner, assessments, saved conversations |
| tutor, coaching, examiner and guided Speaking together | `COMPANION_ENABLED=false` | assessments and ordinary practice |
| descriptions of maps and processes | `AI_PRACTICE_VISUAL_LOCAL_ENABLED=false` | assessment without them |
| Google Gemini | `GEMINI_ENABLED=false` | everything on this server, slower |
| the model on this server | `LOCAL_AI_ENABLED=false` | Gemini, for learners who agreed; private material gets no answers |
| Writing or Speaking assessment | `AI_WRITING_ENABLED=false`, `AI_SPEAKING_ENABLED=false` | the other one |
| all AI | `AI_ENABLED=false` | everything without AI |

Coaching, the examiner and guided Speaking have one common switch. There is no separate one.

The way back to an earlier release is `deploy/rollback.sh` (see [the release plan](phase10-release-plan.md)). A release before `77a6440` does not know the new consent and treats it as none: nothing more is sent to Google
until the learner agrees again there.

## Consent

| Agreed to | Writing answers to Gemini | Tutor questions to Gemini |
|---|---|---|
| nothing | no | no |
| the notice of 2026-12-17 | yes | no, until the learner agrees to the newer one |
| the notice of 2026-12-23 | yes | yes, except private material and conversations that began on this server |

Recordings have their own agreement. Settings shows all of it and takes it back.

## Pictures (2026-12-26)

The owner decided that both reviewers see the picture of a Task 1 question.

| Picture | Reviewer on this server | Google Gemini |
|---|---|---|
| charts, maps and processes Atlas drew (1,057) | yes | yes, with the learner's consent |
| official sample pages (6) | yes | yes, with the learner's consent |
| private material (`legacy-msg`, 15) | yes | never |

Settings: `AI_ATLAS_VISUAL_CLOUD_ENABLED=true` for Gemini; `AI_PRACTICE_VISUAL_LOCAL_ENABLED=true` and `LOCAL_AI_IMAGE_MODELS` for this server. The model server needs its picture reader
([provider configuration](ai-provider-configuration.md)). The table below is about the figures as text, which stay as they were.

## Chart data, per source

| Source | First step | Later, if wanted |
|---|---|---|
| Charts written by Atlas (52) | local reviewer | figures to Gemini, with a named approver and the learner's consent |
| Gapminder (48) | local reviewer | – |
| World Bank data (905) | local reviewer | – |
| 9 `EG.CFT.ACCS.ZS` | stay closed | – |

To open sources: stop the services, publish with the new `--charts` and a new authorization, start. That switch is
already on for the 43 descriptions, so publishing a source opens it at once for every learner. To close at once: set it to `false` and restart the worker.
Reports that already used a chart keep their text and their evidence record.

The comparison of a report with a chart is a check of figures, units and dates by a model, on a handful of benchmark answers so far. It is not a measured accuracy, and bands are not corrected by it.

## Not part of any stage

Automatic approval of exam papers, open registration, new models, other spending limits, Funnel for the portal, calibration of bands (the 20 provisional records stay held out).
Still open from earlier phases: recording on an iPhone, a test with a screen reader, a backup outside this host.
