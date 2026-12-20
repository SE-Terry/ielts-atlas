# Workbook architecture

## Data and ownership

Atlas keeps the existing Better Auth identity and Nest request guard. Every learner query derives its owner from that guard. The Drizzle SQL layer reads versioned JSONB definitions in wb_courses. Course series, level, units, lessons and activities live in the immutable body. Each activity is one answerable item with instruction, example, prompt, hint and feedback. Lesson and unit boundaries are explicit. Flattening the array sets the recommended sequence without locking access.

A wb_sessions row is both an enrollment and a resumable workbook, unique by owner, course and version. It records start, update, active state, cursor and per-activity drafts. A transaction locks the owned row while changing a draft, submitting, pausing or linking a practice. An inactive session rejects writes until resumed. Older published versions remain visible to their existing learners. Attempt insertion clears its draft. Correctness is nullable for self-review tasks. wb_attempts is append-only through the API and update-protected in PostgreSQL. Account deletion cascades. wb_notes stores one private document per owner and scope.

The latest attempt controls outstanding errors. Earlier attempts remain in history. A correct or self-reviewed required activity counts toward completion. An incorrect retry reopens review. Optional items do not block completion. Unit, lesson and course totals derive from required activities. Accuracy includes graded attempts only. No band conversion, AI estimate or elapsed-time inference occurs. Concurrent devices reconcile on refetch. Drafts and notes are last-write-wins. Local draft recovery uses the existing browser backup and a session, activity and attempt-count key. A shared browser profile can retain unsynced text. Use separate profiles on shared machines.

## Service boundary

All paths below follow /api/v1 and require a learner session. See packages/contracts/learn.ts for the wire shapes and apps/api/src for handlers.

| Method and path | Behavior |
|---|---|
| GET learn | Public course fields, owner's sessions, submitted feedback, links and notes |
| POST learn/enroll | Open or reactivate one course version |
| PUT learn/sessions/:id | Set active, current, draft response or attach a practice |
| POST learn/sessions/:id | Validate and append an attempt, then return the session |
| GET learn/practices | Latest 100 non-abandoned practices of this owner |
| PUT learn/note | Upsert one scope or delete with empty body |
| GET textbooks | Metadata, published resources and personal reading logs |
| PUT textbooks/:id | Merge manual study fields or validate page and bookmark changes |
| GET textbooks/:id/search | Case-insensitive literal search within approved pages of one asset, up to 50 excerpts |
| GET textbooks/:id/page | Accessible text of one approved page |
| GET assets/:id and assets/:id/content | Reuse authenticated metadata, approved PNG pages and audio byte ranges |

The public course schema strips private answers and explanations. The API applies the shared compareList routine for accepted alternatives, unordered selections and ordered responses. It rejects duplicates and unknown choices. Imported text renders as plain text. No course HTML, arbitrary URLs or externally loaded scripts are executed. Keep course source, staging data and operator files outside the static web root. Operator actions require shell access.

## Integration

wb_books, wb_resources and wb_pages join the existing versioned sources, documents and assets by SHA-256. The separate atlas-learning-v1 version never replaces the exam publication. wb_positions stores manual and reader page numbers separately. Bookmarks apply to the current document and reset on changing documents. Authorized publication is for the entire invited audience only. Never publish copies licensed for an individual. The reader requests one page at a time. The storage verifier uses TEXTBOOK_ROOT for textbook attachments and ASSET_ROOT for exam assets. It reads the full object server-side to check its digest. Benchmark before enabling large books.

The separate practice routes control timers, eligibility, answer keys, scoring and assessment. wb_links references an owned practice with a matching skill. The API looks up the latest assessment through submission_revisions and assessment_jobs. Users can follow that reference to the existing results. No job is enqueued by a Workbook action. Text-only speaking and writing are self-review tasks. Recording, feature flags, consent, cloud budgets, local inference and notifications remain with Phase 5.2. Vocabulary links open the existing search and sense selection, followed by the existing FSRS deck. Course activity never changes BlackTim records.

The current learn projection returns full published course outlines and all personal attempt history. Add pagination and separate session detail before publishing a large curriculum. Only published resources with a grant covering all invited learners should enter the shared asset service.

## Reader and assessment references

GET, PUT and DELETE /api/v1/textbooks/:id/practices accept asset and page, with practiceId on writes. The server verifies the published book, eligible page and practice owner. Links keep the original practice, revision and assessment lifecycle. The current result appears wherever that practice is linked. Workbook links additionally require a skill match. Linking never submits, copies answers or queues a review. A page reference records the learner's choice of related practice and makes no claim of question equivalence.

Writing and Speaking use ordinary practice to submit and request eligible assessment. A Workbook self-review submission completes that instructional activity independently of a linked job's outcome. A practice link alone cannot complete a lesson. Keep a valid submission on failure or cancellation. Use the existing history and retry controls. The pending estimate is “Estimated assessment time: 5–15 minutes.” No commercial page, private note or textbook recording is attached to a provider request by linking.

The position endpoint locks one learner/book row and maintains per-document pages and bookmarks under documents. Page notes use the book, document and physical page as a private scope. The shared catalogue offers unit jumps and reviewed recordings. Remaining pages use reference study, notes and normal practice without synthetic answers or scoring.
