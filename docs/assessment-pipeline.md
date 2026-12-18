# Assessment pipeline

1. **Submit** (API): completed practice, consent check, quotas (pending and daily), immutable
   revision (checksum; idempotent), job `queued`, event `saved`. The learner sees the
   confirmation and the 5–15 minute estimate; nothing waits on the model.
2. **Prepare** (worker): official rubric from the registry (mandatory, verbatim); optional
   references by profile (`assessment_examples`, `assessment_feedback`), cloud-eligible only for
   Gemini; calibration exclusions honoured.
3. **Independent reviews in parallel**: Gemini and the local model each get the same task,
   question, response and rubric, never each other's output. Local prompts are counted exactly
   (model tokenizer) and fitted to the 40k budget; overflow is an error, not a truncation.
4. **Validation** (code): exactly the task's four criteria; bands on the half-band scale;
   quotes and annotation offsets must exist in the response (invented ones removed and counted);
   the task band is recomputed (average, rounded per the official rule); ≤ 20 words = band 1.
5. **Disagreement policy** (configurable orchestration rule, not an IELTS rule): none / minor
   (< 1.0: consolidate) / major (≥ 1.0: targeted cross-review of the disputed criteria only) /
   deep (≥ 1.5: cross-review, uncertainty kept); contradictory corrections trigger cross-review.
6. **Consolidation**: Gemini when consented (receives only the two reviews and the learner's
   text), otherwise local; bands must lie within the reviewers' final range; never averaged.
7. **Outcome**: `completed`, `completed_with_uncertainty`, `partially_completed` (one review),
   or `failed`; notification; results show the consolidated view and each provider's own review.

Failure handling: leases with heartbeats; a crashed worker's runs are reclaimed; retries are
bounded and only for incomplete provider work; a finished Gemini review is kept when the local
review fails. Local stream deadlines: connect 10 s, first byte 900 s (cold load + long prompt),
120 s of silence, overall deadline; a stream that ends without finishing is "interrupted".

Measured (2026-12-18, warm model): 275 s from submission to result for a 225-word essay;
local review 252 s on the critical path, Gemini 19 s, consolidation 13 s.
