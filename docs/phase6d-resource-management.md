# Phase 6D: textbooks, audio, mappings and the question bank

## Textbooks and files

- **Textbook records** (`wb_books.metadata`, validated by the `book` contract) can be created and edited: title, series, level, edition, publisher, ISBN, band, programme and description. Each edit stores before and after in `admin_revisions`.
- **Files** (`wb_resources`) can be edited: title, category, unit, track, transcript reference and edition ISBN. The original file is never changed.
- **Publish and withdraw.** `POST /textbook-resources/:id/publication`. Withdrawing hides the file from learners at once, and reading positions are kept. Teacher resources, answer keys, restricted categories and blocked deliveries cannot be published.
- **Preview.** `GET /media/:id` streams PDFs and audio to the owner only, with byte ranges. Paths are resolved under `TEXTBOOK_ROOT` and checked with realpath.

## Page-to-recording mappings

`admin_audio_mappings` records each mapping:
- the PDF, page and printed exercise reference (for example *Listening 2*);
- the recording;
- a state: `verified`, `probable`, `ambiguous` or `unresolved`;
- evidence, the actor and when it was made.

A changed mapping supersedes the old row, which is kept as history.

- **Learners see only `verified` mappings.** After every change, `linkedAudio` on the PDF resource is rebuilt from the current verified rows.
- **Same textbook only.** A recording from another textbook is refused with 409. This blocks the Complete 6.5–7.5 edition mix-up from recurring. A verified mapping needs a recording, and the page must be one of the PDF's approved pages.
- **Existing mappings.** On first use for a PDF, existing `linkedAudio` entries are adopted as verified rows with the evidence "Imported from the textbook intake" and the exercise "page N". Nothing is invented: unknown pages stay unmapped until the owner listens and decides.

## Question bank (catalogue revisions)

The acquired catalogue version is never changed in place. The owner collects edits (`catalog_edits`, state `pending`):

| Kind | Editable fields |
|---|---|
| prompt (Writing, Speaking) | body, topic, category, cue, questions, themes, ready |
| section (Reading, Listening) | passage, transcript |
| block (question group) | instructions and items, kind, ready |
| item (answer key) | accepted answer(s), explanation |
| vocabulary | CEFR level, part of speech, guide word, topics |

The owner can also withdraw prompts, sections and vocabulary (a note is required) and create new Writing or Speaking prompts.

**Publish revision** (`POST /catalog-revision/publish`, under the importer's advisory lock 18234):
1. Copy the acquired base version's tables into a new version `curated-<time>-<base>`.
2. Apply every active edit in order. A new body creates a `curated-<edit>` canonical text, and a withdrawal removes dependants.
3. Switch the `publication` and record the revision in `catalog_revisions`.

What was reviewed against the import is not copied. The revision's manifest names the import (`curated.origin`), and the lesson notes and Task 1 chart descriptions are found through it (`packages/ai/edition.ts`). Practice handed in on an earlier version of the same import still counts. Notes of a section the revision changed or removed are withheld, and so is the description of a replaced picture. The worker rebuilds the search index within a minute; until then the texts of the previous version stay in use.

Practices already started keep the version they began with. Discarding an edit and publishing again undoes it. Learners' review schedules for vocabulary are never changed by catalogue edits.

Not implemented: attaching a new Task 1 chart image to a new prompt. The screen says so.
