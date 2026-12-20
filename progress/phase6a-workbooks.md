# Phase 6A workbook implementation plan and progress

**Goal** — Give invited learners original guided courses and rights-aware textbook companions.

**Architecture** — NestJS authenticated routes and PostgreSQL store versioned definitions separately from private attempts and notes. Next.js uses allowlisted Zod views. The uv pipeline stages reviewed documents for an explicit publication step.

**Spec** — Owner's Parallel Phase 6A brief, 19 December 2026. Course work is independent of textbook permission and provider availability.

- [x] A. Branch feat/phase6a-textbook-workbooks from 5f6341dc59c542d2cc647cf55beb174989bc9659. Dedicated PostgreSQL 17 container on loopback 55461, dev and e2e DBs migrated through 009. Web/API pairs 3610/3611 and 3612/3613. Only educational exports copied. No production connections.
- [x] B. Inventory both series and verify source permissions.
- [x] C. Test evidence, checksum, layout and audio processing. Gate display separately.
- [x] D. Validate versioned packages, then test dry and idempotent import.
- [x] E. Exercise learner-scoped API, history and review under two accounts.
- [x] F. Test practice ownership and existing vocabulary and assessment links.
- [x] G. Render the catalogue, companion, reader and workbook at phone and desktop widths.
- [x] H. Check independent curriculum and every answer against the server.
- [x] I. Run build, typecheck, lint, accessibility and regression tests. Document handoff and leave branch unmerged.

B. Verified both source articles and seven edition records. No publisher permission established for the advertised bundles. Commercial volumes remain metadata only with companion study.

C. Validated a zero-authorized-resource staging manifest and exercised extraction with synthetic media. Added separate approval for publication and kept protected pages outside the learner registry.
D. Migration 060 applied to both isolated databases. Verified dry run, import and repeated import of four original programme versions with eight Atlas assets. Both environments have their own fresh learners.

E. Two fresh accounts exercised draft recovery, pause and resume, cross-learner rejection, private notes, historical corrections and completion for all four courses. Added persistent companion logs and bookmarks.

F. Linked existing practice sessions in all four skills including text submissions in Speaking and Writing. Verified ownership and a real vocabulary card on the isolated stack with AI disabled.

G. Verified 34 Chromium views across desktop light and mobile dark, including the guide in page and text modes. Fixed narrow audio playback controls. Confirmed progress after a corrected attempt.

H. Editorial expectations and HTTP grading agree for 33 objective items. All 18 self-review submissions stayed ungraded. The six instructional tracks and separate reader recording are synthetic originals.

I. Final isolated verification passed 123 JavaScript tests and 38 Python tests. One existing licensed descriptor fixture was unavailable. Both database migrations, immutable version rollback, reviewed staging rejection, browser audit, lint, typechecks and builds passed. The Speaking mock timing fix is isolated in 0227c5e. Read docs/phase6a-integration-handoff.md before reconciling the two branches. No merge, push, production migration or deployment.

## Phase 6A.1 family library

- A. Continued from ada201c on the existing isolated branch. Confirmed loopback ports, two workbook databases, closed signup and disabled inference. Main was dirty and left untouched.
- B. Both article GETs returned 200. Each of five SharePoint HEAD chains returned 302 then 403. Checked seven public publisher sample PDFs and distinguished earlier Mindset editions. No grant for server storage established.
- C. Added owner intake, private review drafts, bounded resumable transfers, ZIP safety and full local audio decoding. Empty owner directory and no authorized commercial transfer. All original media verified.
- D–F. Reused book ids, media routes and workbook APIs. Verified eight hard-linked original assets, separate family logs and authenticated withdrawal. All four courses and 51 activities remain.
- G. 46 Python tests passed, one licensed rubric test skipped. 106 API and AI tests and 17 web tests passed. Typechecks, lint, build, 34 browser states and two separate playback checks passed.
- H. Stored the private acquisition manifest, source observations, file checks, audio inventory, missing-resource list and family-access evidence in reports/. Updated the handoff. No commercial file, production change, push, merge or migration.

## Phase 6A.2 · 20 December 2026

- Rechecked the five links via GET and Chromium. Folder listings visible, 234 MP3 names and five ZIP references. No authorized binaries established.
- Audited the four specified local roots. No matching volume identified among 61 unique hashes. Recorded publisher components, edition conflicts and one consolidated request in the edition guide.
- Verified the original library, family isolation, anonymous denial and browser regressions. Generated four private reports and updated the handoff. No runtime or production changes.
