# Phase 4.2 design system: Passport

The learning app's visual system since Phase 4.2. It replaces the "Modern Card Catalogue" look.
Tokens live in `apps/web/app/globals.css`; components use the semantic roles below, never raw colours.

## Idea

The learner's IELTS journey as a passport. A midnight-green **cover** holds the shell and the
Overview's data page; the **pages** are warm ivory security paper in light mode and midnight paper in
dark mode. Finished practice earns an inked **stamp** in that skill's colour. Stamps record facts only:
a skill is stamped when the learner has completed practice in it, never for streaks or predictions.

The practice workspaces are the exception: they use the **exam frame** (`components/exam`), which copies
the computer-delivered IELTS test so learners practise on the screen they will meet on test day.

## Colour roles

| Role | Light | Dark | Use |
|---|---|---|---|
| `paper` | #f4f2ea | #0a1411 | Page background |
| `surface` / `surface-raised` / `surface-sunk` | #fbfaf5 / #fff / #ebe8dd | #0f1d19 / #142722 / #07100d | Cards, popovers, wells |
| `ink` / `ink-muted` / `ink-faint` | #13221c / #4a5a53 / #5f6e67 | #e6efe9 / #a7b8af / #85988e | Text |
| `rule` / `rule-strong` | #dcd8ca / #8a8a7b | #1f342d / #52695f | Borders |
| `cover` / `cover-raised` | #0c1d18 / #15302a | #060e0b / #10221c | Shell, data page (dark in both themes) |
| `on-cover` / `on-cover-muted` | #e8f0eb / #a3b9ae | same family | Text on the cover |
| `foil` | #2fcf9c | #2fcf9c | Highlights on the cover: active nav, next-entry button, logo |
| `primary` / `primary-ink` / `primary-tint` | #10805f / #0b6a4e / #dcefe6 | #22b98b / #4fd3a8 / #0f2e25 | Actions and links on pages |
| `correct`, `wrong`, `warn`, `info` (+ `-tint`) | | | States |

Skill inks: each has a fill (`writing`), a text-safe ink (`writing-ink`) and a tint (`writing-tint`).

| Skill | Fill (light) | Meaning |
|---|---|---|
| Writing | amber #e8a33f | Writing tasks, Writing stamps |
| Speaking | coral #ec7a6f | Speaking |
| Reading | emerald #1fae83 | Reading |
| Listening | ocean #4f95d4 | Listening |
| Vocabulary | lime #a3c955 | Words, due counts |
| Textbook | ochre #d4a656 | Textbooks, courses, Workbook |
| AI | periwinkle #6b70e8 | AI estimates and disclosures only |

Every text pair (ink on surface, skill ink on its tint, on-cover on cover) meets WCAG AA 4.5:1 in both
themes. The checker used is in the Phase 4.2 accessibility report. Fills such as `ai` on the cover are
for marks and charts only, not text.

Old role names (`shell`, `ochre`, `drawer`, `label-edge`, `desk-card`) remain as aliases so unmigrated
code still renders; no component in `app/` or `components/` uses them any more.

## Type

- **Manrope** (variable 400–800, self-hosted, latin, latin-ext and Vietnamese subsets, 48 KB in total) for
  interface, headings and figures (`tabular-nums` for numbers).
- **Literata** (unchanged) for long reading: passages, prompts, sample answers, the annotated essay.
- **Arial / Helvetica / Liberation Sans** inside the exam frame only, matching the test.
- Headings: extra-bold, tight tracking. Labels on the cover: 11px, bold, 0.14em tracking, uppercase.
- Vietnamese text is checked in the phrase list and the learner name on the data page.

## Shape, depth and texture

- Radii: 6 / 10 / 16 / 22px (`rounded-md` … `rounded-[1.375rem]`). Cards are `rounded-2xl`.
- Shadows: `shadow-1` (resting cards), `shadow-2` (hover, popovers), `shadow-3` (the passport spread, menus).
- Guilloche: a fine repeating ring pattern (`.guilloche`, `--guilloche`) behind the Overview and on the
  passport pages. Decorative, low contrast, never behind body text in long reading.
- Stamps: rotated (−8° to −14°), 2.5px or double borders in the skill ink. An unstamped skill shows a
  dashed, unrotated frame in `ink-faint`.

## Motion

Tokens: `--ease-out`, `--dur-1` 150ms (hover, press), `--dur-2` 220ms (reveals), `--dur-3` 420ms (entrance).
The Overview spread and stamp cards rise in once, staggered 60ms (`.rise`, `--i`). Hover lifts cards 2px.
Under `prefers-reduced-motion: reduce` every animation and transition is cut to 0.01ms (a test checks this).
No animation conveys information.

## Illustration

Two original isometric illustrations (`public/illustrations/*.webp`), drawn as SVG in
`apps/web/design/illustrations/` and rasterised locally; provenance in `PROVENANCE.md` there. No
WebGL runtime ships. They appear on the sign-in panel and on empty states only, always with `alt=""`.

## Shell and navigation

- Desktop (header at least 66rem wide): cover top bar with Overview and the five Study links, then
  **Resources** (Library, Saved) and **You** (Assessments, Tutor, History, Progress, Settings) disclosure
  menus, notifications, and the account menu (name, Settings, Sign out).
- Narrower, or at large text sizes: a menu button opens the full map in a drawer. The switch uses a
  container query in rem, so 200% text never overflows.
- Phones: a five-tab bottom bar on the cover colour (Overview, Writing, Speaking, Reading, Vocabulary),
  64px tall, with safe-area padding.

## Components

| Component | File | Notes |
|---|---|---|
| Button, LinkButton, Tag, Notice, Empty, Failure, fields | `components/ui.tsx` | Primary has a soft emerald shadow; Empty can carry an illustration |
| ShelfMark (stamp code) | `components/shelf.tsx` | Colour from `inkFor(mark)` |
| Passport spread, visa, stamp cards | `app/(learning)/overview.tsx` | Real data only |
| AI report: estimate seal, BandScale, margin notes | `components/ai/report.tsx` | Text and notices unchanged |
| Exam frame | `components/exam/*` | See the exam section below |
| Textbook cover, shelf, reader, course outline, Workbook | `components/resources/*` | Bound to the authenticated learning APIs in Phase 6B.2 |

## Exam frame

`ExamScreen`, `ExamHeader`, `ExamClock`, `PartBanner`, `QuestionNavigator`, `Divider`, `MarksProvider` /
`Markable` (highlight and notes with the CSS Custom Highlight API). Neutral white or dark neutrals,
blue accent #1f4f8f, test face; text size (standard, large, extra large) and contrast (black on white,
white on black, yellow on black) are learner settings. Practice mode and Test conditions are described
in `docs/frontend.md`.
