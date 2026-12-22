# Phase 8 resource contract

Use the server function `candidateQuery(v)` in apps/api/src/coverage.ts against the active publication. The authenticated catalogue coverage endpoint counts positions and canonical prompts. Only the candidate query checks full-paper structure. Persist version, area, source, candidate ID and ordered section IDs. Never pick by list offset. Resolve eligibility again at launch and before media delivery. Respect published corrections and withdrawals even for pinned sessions. Keep historical answers private. Require a new reviewed version for a changed key, page range or recording.

| Component | Selection rule | Test constraints |
|---|---|---|
| Reading | Single module, one complete original paper, three ordered sections and exactly 1–40 with instructions, permitted pages and keys. Retain all dependent texts and figures. | 60 minutes including answer entry |
| Listening | One reviewed original recording covering all four parts. Current storage uses one section for the entire test. Require matched script and 40 keyed positions. | Four parts of ten, about 30 minutes plus computer checking time |
| Writing | Two ready prompts of the same module, distinct canonical IDs. Require checked visual pages for Academic Task 1, audience and purpose for General Training Task 1. | 60 minutes, at least 150 and 250 words. Task 2 carries twice the weight |
| Speaking | GET /api/v1/speaking/scenarios provides topic and ordered IDs for introduction, cue and discussion. Links are Atlas editorial inferences. | 11–14 minutes, including one minute of cue preparation |

Use [IELTS Academic](https://ielts.org/take-a-test/test-types/ielts-academic-test), [General Training](https://ielts.org/take-a-test/test-types/ielts-general-training-test/) and [IDP computer guidance](https://ielts.idp.com/prepare/article-how-computer-delivered-ielts-works). Reconfirm delivery timing before implementing timers. Do not copy the paper listening transfer interval into computer mode.

Tier A requires an intact original with evidence of content review and all dependencies. The query supplies structural candidates only. Review historical editions for current format compatibility, check the file digests against private evidence and confirm the delivery grant before admission. Tier B requires separately approved compatible units with known boundaries, module, context and no shared material. There is no composition allowlist yet. Keep unresolved candidates in C and impossible compositions in D. Never infer approvals from a nonempty permission string alone.

Keep keys and scripts server-side until submission. Preserve alternative strings, unordered selections, word limits and numbering. Use existing objective scoring. Do not convert exercise accuracy into a band. Preserve the distinction between original papers, practice compositions and independent exercises. Do not count cross-products of unreviewed prompts as valid tests.
