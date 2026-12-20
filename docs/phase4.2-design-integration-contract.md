# Phase 4.2 design integration contract

For whoever joins the redesign (branch `feat/phase4.2-immersive-frontend`) with the textbook and
Workbook work (branch `feat/phase6a-textbook-workbooks`, owned by Codex). The redesign ships **no**
textbook data, routes, database tables, ingestion or media API. It ships presentational components that
the real routes can render.

## What the redesign provides

`apps/web/components/resources/`:

| Export | Props | Renders |
|---|---|---|
| `BookCover` | `book: TextbookSummary` | The real cover from `coverUrl`, otherwise a plain typographic jacket (never imitation artwork) |
| `TextbookCard` | `book`, `href` | Cover, title, unit count, ready units, the learner's own progress |
| `TextbookShelf` | `books`, `hrefFor`, `title`, `aside?` | Grid on wide screens, sideways scroll on phones, empty message |
| `EmptyShelf` | — | Illustrated empty state |
| `ReaderFrame` | `title`, `outline`, `page`, `pages`, `hrefForPage` | Contents sidebar, one page (image or text), previous and next |
| `CourseOutline` | `units: CourseUnit[]` | Units with lessons and their real status |
| `WorkbookExercise` (client) | `title`, `instructions`, `items`, `onCheck?`, `busy?` | Gap and choice items; shows results only when passed in |

Types are in `components/resources/types.ts` and are **provisional**: rename fields there to match the
real API rather than reshaping API responses in many places. Rules the components rely on:

1. Every number is real or omitted. `readyUnits`, `progress` and `minutes` are optional; leave them out
   when unknown rather than sending 0.
2. `coverUrl` and `imageUrl` are authenticated URLs from the protected asset API. The components use plain
   `<img>` with `loading="lazy"`; no `next/image` loader is assumed.
3. `WorkbookItem.result` is set only after the server has checked an answer. The component never needs
   answer keys up front.
4. Lesson `status: "unavailable"` renders without a link.

## Where they should appear

- A **Textbooks** item belongs in the **Resources** menu in `components/shell.tsx` (`resources` array) and
  in the phone drawer, which reads the same array. Add one line when the real route exists.
- The Overview's question bank (`BankRows` in `app/(learning)/overview.tsx`) can gain a Textbooks row
  with `mark: "TB"` once there is a real count; `inkFor` maps unknown marks to the textbook ink.
- Use the `textbook` ink (`text-textbook-ink`, `bg-textbook-tint`, `bg-textbook`) for textbook UI.

## Previewing

`/design-preview` renders every component with invented fixtures (`components/resources/fixtures.ts`).
It returns 404 unless the server runs with `ATLAS_DESIGN_PREVIEW=1` (`scripts/preview-stack.sh` sets
it). Never import `fixtures.ts` from a real route. It is safe to delete the page after integration.

## Files both branches are likely to touch

| File | Redesign change | Advice |
|---|---|---|
| `apps/web/components/shell.tsx` | Rewritten (top bar, menus, drawer, tabs) | Take the redesign version, add textbook links to `resources` |
| `apps/web/app/globals.css` | New token set, exam tokens, motion | Take the redesign version; add new tokens as roles, not raw colours |
| `apps/web/components/ui.tsx` | Restyled primitives, `Empty` illustration | Take the redesign version |
| `apps/web/proxy.ts` | `illustrations/` added to the public matcher | Keep the exclusion |
| `apps/web/app/(learning)/overview.tsx` | Rewritten | Re-apply any Phase 6 additions as new sections |
| `apps/web/playwright.config.ts`, `scripts/e2e-db.sh` | Port and database name overridable by env | Defaults unchanged (3010/3110, `atlas_e2e`) |

No API, contract, database or worker file changed in the redesign.
