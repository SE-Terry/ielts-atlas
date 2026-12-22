# Phase 10A integration handoff for Phase 10D

- Branch `feat/phase10a-ai-learning-companion`, worktree `<projects>/ielts-atlas-phase10a`, base `592a65d` (`main`).
- Local candidate: not pushed, not merged, not deployed. The final commit is the tip of the branch.
- Runtime code of 10B and 10C is **not** in this branch; only their contracts are.
- The planned recovery package for 1,014 Task 1 visuals is not a dependency. See "Visual evidence extension".

## Migration order

`120_phase10a_companion.sql`, then `130_shared_ai.sql`. 10C has none. Both are additive and touch different tables.
The planned range 120–129 has nothing else in it.

## Order of work

1. **New 10D worktree from `592a65d`.** Merge 10A, then 10B (`622d1a2`), then 10C (`0279ab4`). A dry run (`git merge-tree`) shows these conflicts:

   | File | With | Resolution |
   | --- | --- | --- |
   | `packages/contracts/package.json` | 10B, 10C | keep all three exports: `./exams`, `./ai`, `./education` |
   | `packages/contracts/index.ts` | 10B | keep `export * from "./companion"`; drop 10B's tutor block, whose fields (`requestId`, `version`, `localOnly`) are already in `companion.ts` |
   | `apps/api/src/tutor.ts` | 10B, 5 places | keep the 10A file, then apply step 2 |
   | `packages/ai/retrieval.ts`, `packages/ai/tutor.ts` | 10B with 10C (both change them; 10A does not) | needs both changes, see step 3 |

   `apps/api/src/admin/ai.ts` and the portal AI page merge without a conflict; look at the page once.
   The contract commits are already here: `64c6aca` is `54727237`, and `ai.ts` equals the one in `622d1a2`.

2. **Join the tutor to the 10B runtime.**
   - `companion/engine.ts`: replace the local `decide()` by `decide("tutor", …)` from `packages/ai/routing`, and pass `hooks.authorize` as `authorize` to `metered`. Then remove `guarded()` from the call. Do not keep both.
   - `tutor.ts`, `POST tutor/messages`: in the same transaction that stores the question, insert `(owner, requestId, conversation)` into `ai_tutor_requests`. Do the same with a new id for each retry, so 10B's window counts retries as 10A does.
   - `askBefore10A` is the path when the companion is off. Replace its body by 10B's ask path, so its checks also hold with the switch off. Keep one `cancel` route (the 10A one; allow it with the switch off).
   - `companion/guard.ts` and `assertTutorAccess` use the same rule. Keep `refuseDuringExam` for its messages.
   - `companion/runner.ts` waits for assessments before it calls the model. `localSlot` may still report "busy" in a race; the learner then sees "could not be reached" and can try again.

3. **Join retrieval.** `companion/retrieval.ts` can call `retrieveTutor`, but **not before two gaps are closed**:
   - `retrieveTutor` lists the allowed kinds. The 10C kinds `writing_guidance`, `speaking_coaching`, `grammar_remediation`, `vocabulary_remediation` and `remediation_pattern` are missing, so their notes would never be found.
   - Its `skill` filter would exclude `grammar` and `vocabulary` notes from Writing questions.
   - Keep 10A's exclusion of `p10c:speaking:ordinary%` and `p10c:speaking:strict%`: these tell the server how to run a mode and are not for learners. Keep `readable()`, which removes index lines from the flat notes.
   - 10C's stronger `protectedRecords` must survive the merge with 10B.

4. **Publish the content** in the test clone with `scripts/phase10c-publish.ts`, and set `EDUCATION_PACKAGE_ROOT` for **both** the learner API and the portal API. The portal card "Learning companion" shows the version, or says that the package was refused.
   The package must match the publication exactly (`2e8798d6…`). A new publication needs a new package.

5. **Assessment disclosure.** 10B fills `assessmentDetail.disclosure`; the report shows it without further work. Check one real response for each case. `claims` in the independent review appears in the reviewer's tab.

6. **Test**, in this order: `scripts/release-tests.sh api ai learning python`, then `admin exams companion`; web unit; `scripts/phase10a-preview.sh db`, `build`, `serve` and `playwright -c playwright.phase10a.config.ts`; then the 10B and 10C suites. Run only one `learning` lane at a time: it clones a shared template.

7. **Real models.** Only with the owner's approval and budget: time a local answer, and read a sample of answers for quality. Neither was done here.

8. **Owner decisions:** `COMPANION_ENABLED`, the tutor switch, cloud use, and approval of Speaking exam scenarios.

## Differences to decide

| Topic | 10A | 10B | Suggestion |
| --- | --- | --- | --- |
| Dictionary answers in a conversation | do not make it local | any answer not from Gemini makes it local | 10A: a public dictionary entry is not private |
| Stopped answer | status `cancelled` | status `failed` | 10A; migration 120 allows it |
| Local model busy | the question waits, up to 15 minutes | refused with 503 | 10A |

## Remaining adapters

`engine.ts` (`decide`, `guarded`), `retrieval.ts` (`retrieve`), `askBefore10A`. `education.ts` is not a mock; it reads the real package. Disclosure and
claims are shown from contract fixtures until 10B is connected. The preview uses scripted models and synthetic notes.

## Visual evidence extension

The report page reads `DisclosureV1` only; it never reads `VisualV1` data. New optional fields need no change. A new value for `visual` or
`received` must be added to `disclosureV1` in `ai.ts` first (otherwise the response fails validation); the page then
says "not clear" until `apps/web/lib/evidence.ts` has a sentence for it. Structured data must keep being recorded as `structured`, never
as `image`.

## Local preview

`scripts/phase10a-preview.sh db | build | serve` (loopback only): learner site `http://127.0.0.1:3720`, portal `http://127.0.0.1:3722`. Synthetic
accounts are in `apps/web/e2e/.auth/p10a-learners.json` (ignored by Git, mode 600). Database `atlas_e2e_p10a` in the
isolated test container.

## Known limits

- Recording on iPhone and on a physical phone has not been tested.
- A device without an English voice shows questions as text only.
- The examiner does not listen, so follow-up questions do not depend on the answer.
- No study note has been checked by a person. 218 of 979 know only the section.
- The accuracy of the current reviewers is not measured; no band is corrected.
- Rollback: switch `COMPANION_ENABLED` off; that needs no database change. An earlier release works with the migrated tables, except that it
  does not know the status `cancelled` and cannot open a conversation with a stopped answer. Before going back that far, run
  `update tutor_messages set status = 'failed', content = 'You stopped this answer.' where status = 'cancelled'`.
