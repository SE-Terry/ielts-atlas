---
version: 1
slug: "app"
primary_target: "app"
related_targets: []
---

# Surface brief: IELTS Atlas learning app (all authenticated screens)

Scope: the authenticated Next.js app in apps/web: shell and navigation, Overview, question banks and detail pages, vocabulary, library, saved, history, progress, assessments and AI reports, settings, sign-in, plus fixture previews for textbooks, courses and Workbook (Codex binds real data). Practice workspaces live inside the separate test frame (components/exam), which copies the computer-delivered IELTS test and is not restyled by this direction.
Mode: Operate (Read inside passages, prompts, sample essays and reports).
Audience: adult and young-adult IELTS candidates in one family (Vietnamese learners), long sessions on a laptop, short sessions on a phone, private tailnet.
Job: know what to study next within seconds, start or resume practice, read honest feedback, trust every number.
Proof: live catalogue counts, the learner's own sessions, vocabulary schedule and AI assessment records.
Constraints: no fabricated progress, bands, streaks or stamps; AI estimates labelled; exact calibration notice and "Estimated assessment time: 5–15 minutes."; Speaking recording notice kept; both themes designed; Vietnamese glyphs; WCAG 2.2 AA.
Open decisions: textbook, course and Workbook data contracts (provisional until Codex publishes docs/phase6b-frontend-integration-contract.md).

## Direction contract

THESIS: The learner's IELTS journey as a passport: a midnight-green cover holds a data page (who, which module, target band, exam date) and visa pages where every real finished practice is an ink entry stamp. It refuses the KPI-card SaaS dashboard and the cream-paper serif card catalogue the owner rejected.

OWN-WORLD: Cover: deep midnight forest (#0a1411 to #112620) with emerald foil light (#1fb789) and fine guilloche line-work. Pages: midnight paper in dark mode, warm ivory security paper (#f6f4ec) in light mode, both with a faint guilloche field. Inks: amber Writing, coral Speaking, emerald Reading, ocean Listening, lime Vocabulary, ochre Textbooks, periwinkle AI. Manrope for interface and display, Literata for long reading, a plain test face inside the test frame. Stamps: rotated inked frames, double rules, dated.

STORY: The learner opens the passport, reads their data page, sees the next entry (resume or start), sees which skills hold stamps and what is ready, opens a skill into a dense list, practises in the exam frame, then reads feedback that shows both reviewers side by side and where they disagree.

FIRST VIEWPORT: Desktop: midnight top bar (logo, Study links, Resources and You menus, notifications, avatar); a two-page passport spread: left data page (name, module, target, exam date, this week, words due) with guilloche and a machine-readable line drawn from real data; right next-entry page with the resume/start action and any pending feedback stamp; below, five skill stamp blocks with real ready counts. Mobile: cover header, data page condensed, next entry, stamps in a two-column grid, bottom tabs. Primary action: the next-entry button.

FORM: Passport (IMPECCABLE'S PICK; my top-ranked grounded candidate 1, chosen by the owner over the assigned test-day kit), seed:935fcd930f7f4d33. Raises: states stamp and stay visible (ticket wallet), rank by weight in dense lists (timetable), report evidence hangs beside the essay (centre rail), destructive actions isolated (console).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
