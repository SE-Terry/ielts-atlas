# Publishing course packages

Use courses/foundation.json as a short, executable example and courses/intermediate.json for multi-unit sequences. Review packages in a private checkout. Never put answer-bearing JSON under apps/web/public. Reference definitions live in packages/contracts/learn.ts and apps/api/src/course-package.ts. Only operator-reviewed Atlas originals are accepted as course packages in this release. Commercial references go through [separate review](textbook-source-policy.md).

1. Choose a stable lowercase course id and positive version. Add series, level, estimated band range, title, description, minutes, objectives, prerequisites, skills and source. Write the exact source value "Atlas original" only for independently authored material. One package per course id in a release.
2. Order units and lessons explicitly and give their activities unique ids throughout the course. Use lowercase ASCII letters, numbers and hyphens with a leading letter and a maximum of 80 characters. Include at least one required activity per lesson. Use optional true only for enrichment.
3. Provide title, kind, skill, learn, example, prompt, hint and explanation. Use a word for dictionary lookup and practice for a skill link where useful. Keep the teaching example distinct from the graded prompt. Never place a protected key in a hint, title or transcript available before grading.
4. For single, tfng and ynng supply options and accepted answers. For multiple, answers form a set. For matching and ordering, provide numbered prompts and a complete permutation of options. For short responses list accepted alternatives. Writing, speaking and reflection omit answers and receive self-review guidance. See the activity enum for the full supported set. Never infer a missing key.
5. For listening, supply a safe local MP3 filename and a reviewed script in the private explanation. Regenerate original media following [curriculum notes](workbook-curriculum.md). The generator has a rate table for the four shipped courses. Additional courses can use their own reviewed local clips. Independently check keys, examples, URLs, source rights, playback and transcripts before publishing.
6. Run the commands below in the isolated checkout. Inspect reports/phase6a-content-validation.json after each run. A failed invocation exits nonzero and a prior success report may still be present.

```sh
uv run pytest -q tests/test_curriculum.py
node --env-file=.env --import tsx scripts/workbook-import.ts --dry-run
node --env-file=.env --import tsx scripts/workbook-import.ts
```

The second command validates schemas, identifiers, original media, companion programme references and version conflicts against the selected database. The third publishes originals and refreshes metadata. For reviewed third-party staging run with both --dry-run and --publish-reviewed first. After review, omit --dry-run to reconcile the full published textbook set. An empty approved set withdraws all third-party reader resources. Existing attempts remain linked to their original version. Previous private files remain until retention review.

An existing version must match its full stored body including audio hashes. Bump the version before changing teaching material or a recording. Preserve old audio and published versions for enrolled learners. Use a new course id for a different programme. Re-running a release reuses sessions and avoids duplicating assets. Keep a backup before importing. Invalid packages roll back the database transaction but a failed file copy may leave a private, unreferenced object for inspection.
