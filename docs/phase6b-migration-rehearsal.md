# Phase 6B database rehearsal

The stable branch ends at 009. Apply 060_phase6a_workbooks.sql, 061_workbook_immutability.sql and 062_page_practices.sql through the existing migration runner. No existing migration was rewritten. Recheck the ledger against newer branches before release. Never renumber applied entries.

The rehearsal used local PostgreSQL on port 55461. The development and E2E databases began with the application migrations and a catalogue snapshot without learner data. Compare all original public table counts before seeding Workbook content and after two migration runs, excluding the migration ledger. Repeat with populated Workbook tables and synthetic practices before and after 062. The separate scripted stack includes completed jobs. Local evidence is in reports/atlas*.before, .after, .pre and .post. No production backup was used.

062 links (v, asset, page) to wb_pages and practice_id to practices with cascading deletion, a composite key and a practice index. Ownership follows the practice. Publication updates retained page rows in place. Removing a page can remove its link, so preserve the relationship table in the backup. A withdrawn resource fails delivery and search checks. Test repeated publication, compare counts and open both linked reports.

Before release repeat on a private sanitized restore. Check extensions, invalid constraints, orphan references, learner counts and per-owner totals for attempts, submissions, recordings, reviews, assessments and notes. Restore the rehearsal copy on any unexpected difference. Prefer reverting code while retaining additive tables. Never drop populated tables as routine rollback.
