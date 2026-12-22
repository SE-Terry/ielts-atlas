# Academic intake for Claude and AGY

Use the existing versioned catalogue. Submit a private manifest with the fields below. Keep files and keys in private staging. The following synthetic example carries no approvals.

```json
{"id":"example-lecture","version":"fixture-v1","source":"synthetic","edition":"fixture","module":"shared","skill":"listening","kind":"part","part":4,"groupIds":["example-group"],"numbers":[31,40],"asset":"example-pages","audio":"example-recording","startMs":0,"endMs":310000,"keyRef":"example-key","transcriptRef":"example-script","topic":"ecology","objective":"note completion","difficulty":null,"confidence":null,"durationSeconds":310,"evidence":[],"eligible":false,"published":false,"withdrawn":false,"practiceReady":false,"assessmentReady":false,"mockReady":false}
```

AGY should include the original digest and edition, permitted page ranges, question instructions, numbering, diagrams, accepted variants and evidence for every link. For audio, include track digest, pause and direction checks, and exact script boundaries. Distinguish classroom material, independent practice, an intact paper and a compatible component. Keep teacher, withdrawn and unverified dependencies private. Use a new revision for corrections.

Claude should scope selection to Academic Reading and Writing plus shared Listening and Speaking. Recheck the active version, resource grants and withdrawals at launch. Keep prior sessions pinned. Use stable IDs with version, never list indices. Absence of affirmative certification excludes mock use. Never infer approval from item count. Independent practice does not establish compatibility with another paper. A complete recording does not imply independent parts. Do not double-select a recording and its extracts. Preserve unknown difficulty and confidence as null.

## Readiness service

Call `academicReadiness(v)` in apps/api/src/coverage.ts on the server with the current publication. Its projections are `reading`, `readingAssembly`, `listening`, `parts`, `writing1`, `writing2` and `scenarios`. The certified pools and compatible reading assembly remain empty. Treat every returned list as practice candidates until independently cleared. Native track offsets use milliseconds and the complete original file. Part 3 retains positions 21–30. Never infer part from duration. Resolve the session's original version for review and re-evaluate withdrawal for new use. Use existing practice routes to enforce key and transcript timing.

The private phase9-academic-manifest.json supplies edition and track identities, part contexts, precise source page and script ranges, review evidence and unresolved metadata. The eligible Speaking combinations in scenarios.ts are editorial. Use the tuple of topic and ordered IDs together with the version. Do not reinterpret unrelated textbook activities as exams. No AGY extraction was imported in this revision.

## Publishing and rollback

Keep the earlier Cambridge review and acquisition inputs. Place the supplementary normalized source records in the private academic/review.json under K with the reviewed OCR page files. Require a separate visual key check before binding each approved record to its SHA-256 in academic/checked.json. Digest input is Python json.dumps(row, sort_keys=True).encode(). The check detects drift after review. It does not authenticate reviewers or establish correctness by itself.

1. Restore the latest educational catalogue into isolated PostgreSQL. Apply no new migrations. Keep synthetic accounts separate. Reject any mismatched base publication or intervening administrative edit. Reconcile every withdrawal before proceeding.
2. Run the guarded preview publisher in dry-run mode, then with --apply-dev twice. Compare identities and previous rows except for version. Verify asset hashes, learner access, blocked pages, objective scoring and admin withdrawal. Use the section-specific script after submission only. Keep source PDFs and raw reviews private.
3. For a future approved release, use a reviewed production path. Never relax the preview connection guard. Preserve all existing versions and administrative revisions. Exclude unapproved legacy additions from any Academic-only delta. Stage assets first, validate a new version in a transaction and switch the publication pointer last. Do not promote the preview database or its accounts. Check Phase 7 plan references and existing activity history. No new AI grants.
4. Smoke-test shared and private access, archived sessions, media and administrator coverage. On failure stop new selection, preserve activity since activation and restore the prior compatible publication pointer and code. Keep referenced versions readable under the original access rules.

## Retrieval

Run scripts/knowledge/academic_eval.py with a private read-only psql wrapper and output path. Its probes measure labelled metadata and keyword eligibility. Semantic ranking and provider calibration require a separate held-out review. Never infer examiner scores for unlinked scripts. Retain exact official rubric text and current provider policy.
