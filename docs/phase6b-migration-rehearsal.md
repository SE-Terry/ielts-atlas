# Phase 6B database rehearsal

Phase 6B.2 used a disposable atlas_rehearsal on the dedicated test server documented in [development](development.md). An older synthetic integration dump without wb_* tables was restored with the ledger and functions aligned to 001–009 on the clone only. No production backup was restored.

Run packages/database/migrate.ts against that isolated restore with the existing extensions available. Check Better Auth separately from the advisory-locked application transaction. The only new application migrations relative to Passport are 060_phase6a_workbooks.sql, 061_workbook_immutability.sql and 062_page_practices.sql in that order. Keep previous migrations immutable. Do not publish content until the checks pass.

The migration took 2.055 seconds and a repeat took 2.101 seconds with no new migration. The same 50 baseline table counts excluding the ledger survived. This included synthetic submissions, sessions, recordings, assessments, cards and reviews. The bookmark table started empty, so bookmark persistence was checked in browser tests. The new schema had 13 foreign keys, ten primary keys, three checks, one unique constraint and 13 valid indexes. The private rehearsal report contains the count comparison.

062 links (v, asset, page) to wb_pages and practice_id to practices with cascading deletion, a composite key and a practice index. Ownership follows the practice. Publication updates retained page rows in place. Removing a page can remove its link, so preserve the relationship table in the backup. A withdrawn resource fails delivery and search checks. Test repeated publication, compare counts and open both linked reports.

Before release repeat on a private sanitized restore. Check extensions, invalid constraints, orphan references, learner counts and per-owner totals for attempts, submissions, recordings, reviews, assessments and notes. Restore the rehearsal copy on any unexpected difference. Prefer reverting code while retaining additive tables. Never drop populated tables as routine rollback.
