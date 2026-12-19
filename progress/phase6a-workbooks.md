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
- [ ] G. Render the catalogue, companion, reader and workbook at phone and desktop widths.
- [ ] H. Check independent curriculum and every answer against the server.
- [ ] I. Run build, typecheck, lint, accessibility and regression tests. Document handoff and leave branch unmerged.

B. Verified both source articles and seven edition records. No publisher permission established for the advertised bundles. Commercial volumes remain metadata only with companion study.

C. Validated a zero-authorized-resource staging manifest and exercised extraction with synthetic media. Added separate approval for publication and kept protected pages outside the learner registry.
D. Migration 060 applied to both isolated databases. Verified dry run, import and repeated import of four original programme versions with eight Atlas assets. Both environments have their own fresh learners.

E. Two fresh accounts exercised draft recovery, pause and resume, cross-learner rejection, private notes, historical corrections and completion for all four courses. Added persistent companion logs and bookmarks.

F. Linked existing practice sessions in all four skills including text submissions in Speaking and Writing. Verified ownership and a real vocabulary card on the isolated stack with AI disabled.
