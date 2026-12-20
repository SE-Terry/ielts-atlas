# Phase 6D: courses and Workbook content

Courses are stored in `wb_courses(id, version, body, published)`. The body of a stored version is immutable, enforced by a trigger, so editing always creates a new version.

## Editor

The course screen edits the full course package with structured forms:

- **Course:** title, level, band, minutes, description, objectives and skills.
- **Units and lessons:** add, rename, reorder and remove. At least one of each must remain.
- **Activities:** add, reorder and remove. Each activity has a title, type, skill, recording, instructions and question, options, accepted answers, what-to-learn, example, hint, explanation and an optional flag.

The activity types are exactly those of the existing Workbook schema (`packages/contracts/learn.ts`): single, multiple, tfng, ynng, blank, completion, matching, ordering, short, formation, error, correction, vocabulary, grammar, writing, speaking, reflection, listening and reading. Writing, speaking and reflection are self-review and never carry a key or a score.

- **Check** (`POST /courses/:id/validate`) runs `parsePackage`, the same validator the learner API uses. It reports units, lessons, activities, scored and self-review counts, or the exact field errors.
- **Save as version N** (`POST /courses/:id/versions`) validates again and stores a draft. `basedOn` must match the latest version, so two tabs cannot silently overwrite each other (409).
- **Publish and withdraw.** New learners start the latest published version. Learners part-way through keep their version and attempts. Withdrawing a version that has learners needs an explicit acknowledgement in a dialog.
- **Duplicate** copies the viewed version into a new draft course. Progress is not copied.
- **Preview** shows an activity roughly as a learner sees it. Answers are never shown in the preview.

New courses start from the smallest valid package (`apps/admin/lib/course.ts`).
