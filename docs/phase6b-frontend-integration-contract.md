# Passport integration contract

The Passport shell, globals, controls and Overview follow e7d6070. Resources links to Textbooks, Courses and Workbook history in desktop and mobile navigation. The Overview TB entry uses the authenticated shelf count. Show continuation only for saved positions or actual enrolments. Keep pending assessments, recent results, vocabulary and progress scoped to the learner.

- TextbookShelf consumes useShelf summaries. Show missing audio explicitly. Never substitute a preview book, inferred edition or unverified cover.
- ReaderFrame wraps the existing authenticated reader. Navigate the approved page list, which can contain gaps. Keep the current document and page in the note and practice identity. Preserve zoom, search, bookmarks, approved unit anchors and playback. Unmapped tracks remain browsable within their volume.
- CourseOutline uses actual units, lesson states and session actions. WorkbookExercise renders existing controls with their draft, hints, self-review, scoring and immutable attempts. Never ship scoring keys in the initial payload.
- Page and activity links reuse owned practice submissions and existing assessments. Opening a report never queues a review. Retain consent and disclosure even on repeat visits, the mobile recording warning and “Estimated assessment time: 5–15 minutes.” Keep private notes and commercial source files outside reviewer requests.
- Preserve the vocabulary and FSRS routes and individual history. No separate learner entitlements or per-account copies. Withdrawal must revoke search, metadata and media access.

The temporary design preview and production fixture imports were removed. Use scripted browser scenarios for visual review. Follow DESIGN.md and the existing code-first Passport tokens for further changes.
