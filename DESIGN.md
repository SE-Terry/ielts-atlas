---
name: IELTS Atlas
description: A private IELTS study workspace laid out as a library card catalogue, where every count is live and every gap is labelled.
colors:
  paper: "#f6f3eb"
  surface: "#fffdf8"
  desk-card: "#fffdf8"
  surface-sunk: "#eeeadf"
  drawer: "#eae5d6"
  ink: "#222c2b"
  ink-muted: "#56635f"
  rule: "#ddd9cb"
  rule-strong: "#8e8a79"
  shell: "#143c37"
  shell-raised: "#1e4c46"
  on-shell: "#e7eee6"
  on-shell-muted: "#a9bba7"
  primary: "#267a73"
  primary-hover: "#1f6660"
  primary-ink: "#1f6660"
  on-primary: "#ffffff"
  primary-tint: "#dcebe6"
  ochre: "#c39b59"
  ochre-ink: "#8a5a12"
  ochre-tint: "#f3e7cf"
  label-edge: "#b58c48"
  on-ochre: "#1d1a10"
  correct: "#2b6e3f"
  correct-tint: "#e1efe3"
  wrong: "#a3241b"
  wrong-tint: "#f7e3e0"
  focus: "#1f6660"
  chart-1: "#008a7e"
  chart-grid: "#e2ded1"
typography:
  page-title:
    fontFamily: "Literata, Georgia, Cambria, serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: "2.6rem"
    letterSpacing: "-0.01em"
  desk-greeting:
    fontFamily: "Literata, Georgia, Cambria, serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  dialog-title:
    fontFamily: "Literata, Georgia, Cambria, serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: "1.9rem"
  reading:
    fontFamily: "Literata, Georgia, Cambria, serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.7
  body:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.375rem"
  source-text:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: "1.375rem"
  section-title:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 800
    lineHeight: "1.375rem"
  figure:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: 1.25
    fontFeature: "tnum"
  caption:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  shelf-mark:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 700
    lineHeight: "1.25rem"
    letterSpacing: "0.02em"
    fontFeature: "tnum"
rounded:
  sm: "3px"
  md: "6px"
  lg: "10px"
  full: "9999px"
spacing:
  module: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.primary-tint}"
  button-quiet:
    textColor: "{colors.primary-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.wrong}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-sm:
    padding: "0 12px"
    height: "36px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  shelf-mark:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.shell}"
    typography: "{typography.shelf-mark}"
    rounded: "{rounded.sm}"
    padding: "0 6px"
    height: "24px"
    width: "44px"
  drawer:
    backgroundColor: "{colors.drawer}"
    rounded: "{rounded.md}"
    padding: "12px"
  drawer-label:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.shell}"
    rounded: "{rounded.sm}"
    padding: "4px 8px"
  desk-card:
    backgroundColor: "{colors.desk-card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "14px 16px"
  tag-warn:
    backgroundColor: "{colors.ochre-tint}"
    textColor: "{colors.ochre-ink}"
    rounded: "{rounded.sm}"
    padding: "1px 6px"
  tag-ready:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.sm}"
    padding: "1px 6px"
  tag-correct:
    backgroundColor: "{colors.correct-tint}"
    textColor: "{colors.correct}"
    rounded: "{rounded.sm}"
    padding: "1px 6px"
  tag-wrong:
    backgroundColor: "{colors.wrong-tint}"
    textColor: "{colors.wrong}"
    rounded: "{rounded.sm}"
    padding: "1px 6px"
  nav-item:
    textColor: "{colors.on-shell}"
    rounded: "{rounded.md}"
    padding: "8px 12px 8px 20px"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  due-badge:
    backgroundColor: "{colors.ochre}"
    textColor: "{colors.on-ochre}"
    rounded: "{rounded.full}"
    padding: "1px 8px"
---

# Design System: IELTS Atlas

## Overview

**Creative North Star: "The Card Catalogue"**

IELTS Atlas is a study room's card catalogue rendered as software. Every question, paper and word is a filed card with a drawer code (a shelf mark such as `AW2`, `R·AC`, `S2`, `V·B2`) in its corner; the catalogue drawers on the Overview show exactly how much of each is ready to practise; opening a drawer gives a dense, hairline-ruled filed list; starting a task moves into a quiet, focused workspace. The furniture is a forest-green shell and desk band, ivory card stock, ink lettering, brass label holders, and one saturated teal reserved for the next action.

The system exists to make the learner trust it. Numbers are live from the import, rendered in tabular figures in fixed column positions so nothing jumps. Incomplete material is labelled, never disguised. Practice never scores Writing or Speaking by itself; a band appears only as an examiner's published band on a marked sample, or as an AI estimate the learner asked for, labelled as an estimate and shown with its evidence and limits. The interface face (Atkinson Hyperlegible Next) is chosen for legibility by non-native readers; the reading face (Literata) carries titles and long passages, and covers Vietnamese for the bilingual phrase list.

It deliberately refuses the KPI-card SaaS dashboard (no hero metrics, no gradient tiles, no fabricated streaks, no unlabelled or unsupported band estimates) and the cream-paper serif reading-room default (the ground is ivory stock with a forest structure, and the serif is kept to titles and reading).

**Key Characteristics:**
- Forest shell and desk band frame an ivory catalogue; teal appears only on actions and progress.
- Brass (ochre) label holders carry drawer codes and due counts; ochre is a material, not a text colour.
- Hairline-ruled rows and fixed columns; every count is tabular and every count opens its list.
- Interface in Atkinson Hyperlegible Next; titles and long reading in Literata.
- 4px module, 6px default radius, almost no shadow.
- Light and dark themes share the same roles; every text pair passes WCAG 2.2 AA.

## Colors

A muted forest-and-ivory library palette with one working accent (teal) and one material accent (brass ochre); status colours are reserved for scored answers.

All values are CSS custom properties on `:root` (light) and `:root.dark` (dark) in `apps/web/app/globals.css`, mapped into Tailwind as `--color-*` by `@theme inline`. Components use role names (`bg-surface`, `text-ink-muted`, `border-label-edge`), never raw colours.

### Primary
- **Catalogue Teal** (`primary` #267a73, hover/ink #1f6660; dark #6fc0b5 / #8dd0c6): the only colour that means "act here". Primary buttons, readiness bars, active nav icon, selected segmented options, links (`primary-ink`), focus ring (`focus`). White on teal is 5.10:1; teal text on paper is 6.06:1.
- **Teal Tint** (`primary-tint` #dcebe6; dark #1b3a35): hover fill for secondary and quiet buttons, `ready` tags, info notices, selected-option fill.

### Secondary
- **Brass Label** (`ochre` #c39b59 fill, `label-edge` #b58c48 border; dark #d9b477 / #9c7a40): label holders. The border of every shelf mark and drawer label, the fill of due-count badges (with `on-ochre` #1d1a10 text, 6.75:1), the saved-bookmark state.
- **Ochre Ink** (`ochre-ink` #8a5a12; dark #d9b477): the only ochre allowed as text. "In progress", reference-only and warning tags, the over-time timer, drawer notes. 5.33:1 on paper.
- **Ochre Tint** (`ochre-tint` #f3e7cf; dark #33291a): warn tag and warn notice fill, due-word chips, text selection.

### Neutral
- **Forest Shell** (`shell` #143c37; dark #0a1715): sidebar, mobile top bar, menu drawer; also the colour of section-title rules and shelf-mark lettering in light mode. `on-shell` #e7eee6 on it is 10.26:1.
- **Forest Desk** (`shell-raised` #1e4c46; dark #15302b): the Overview desk band and nav hover. `on-shell-muted` #a9bba7 for secondary text on it.
- **Ivory Stock** (`paper` #f6f3eb; dark #101e1c): page ground.
- **Card Surface** (`surface` #fffdf8; dark #172a27): cards, inputs, panels, workspace bars, bottom tabs. `desk-card` is the same in light and lifts to #24463f in dark so the resume card still reads as a card on the dark desk band.
- **Sunk** (`surface-sunk` #eeeadf; dark #0c1816): skeletons, quiet icon-button hover.
- **Drawer Front** (`drawer` #eae5d6; dark #1c312d): catalogue drawer bodies only.
- **Ink** (`ink` #222c2b; dark #e6ece4): body text, 12.94:1 on paper (dark 14.28:1).
- **Muted Ink** (`ink-muted` #56635f; dark #a3b3a8): secondary text, units, dates, 5.66:1 (dark 7.82:1).
- **Rules** (`rule` #ddd9cb hairlines; `rule-strong` #8e8a79 input borders and dashed empty-state outlines; dark #2a403c / #6d837c).

### Status and data
- **Correct** (#2b6e3f on #e1efe3; dark #7cc58f on #173423) and **Wrong** (#a3241b on #f7e3e0; dark #f08a80 on #3d1d1a): only for scored objective answers, save failures and errors.
- **Chart** (`chart-1` #008a7e light / #22b3a4 dark, validated with the dataviz palette validator; `chart-grid` #e2ded1 / #2a403c): Progress bar charts. Single series only.

| Role | Light | Dark |
|---|---|---|
| paper | #f6f3eb | #101e1c |
| surface | #fffdf8 | #172a27 |
| desk-card | #fffdf8 | #24463f |
| surface-sunk | #eeeadf | #0c1816 |
| drawer | #eae5d6 | #1c312d |
| ink | #222c2b | #e6ece4 |
| ink-muted | #56635f | #a3b3a8 |
| rule / rule-strong | #ddd9cb / #8e8a79 | #2a403c / #6d837c |
| shell / shell-raised | #143c37 / #1e4c46 | #0a1715 / #15302b |
| on-shell / on-shell-muted | #e7eee6 / #a9bba7 | #e6ece4 / #a9bba7 |
| primary / hover / ink | #267a73 / #1f6660 / #1f6660 | #6fc0b5 / #8dd0c6 / #6fc0b5 |
| on-primary / primary-tint | #ffffff / #dcebe6 | #0b1a18 / #1b3a35 |
| ochre / ochre-ink / ochre-tint | #c39b59 / #8a5a12 / #f3e7cf | #d9b477 / #d9b477 / #33291a |
| label-edge | #b58c48 | #9c7a40 |
| correct / tint | #2b6e3f / #e1efe3 | #7cc58f / #173423 |
| wrong / tint | #a3241b / #f7e3e0 | #f08a80 / #3d1d1a |
| focus | #1f6660 | #8dd0c6 |
| chart-1 / chart-grid | #008a7e / #e2ded1 | #22b3a4 / #2a403c |

Dark mode is a class (`html.dark`), set before paint from the learner's choice (`atlas-theme`: system, light, dark) in `apps/web/app/layout.tsx`.

### Named Rules
**The One Teal Rule.** Teal means "the next action" or "how much is ready". Never use it for decoration, headings or categories. Each screen has at most one filled primary button.

**The Brass Holder Rule.** Ochre is a material: label-holder borders, badge fills, tints. It is never text on paper; text in the ochre family is always `ochre-ink` (5.33:1) or `on-ochre` on an ochre fill.

**The Colour-Plus-Word Rule.** Correct and wrong always ship with an icon and a word ("Correct", "Incorrect"); timer and save states always carry an icon and a sentence. Colour alone never carries meaning.

**The Plate Rule.** Colour from source material (Task 1 charts, PDF pages) lives only inside a bordered Plate on a white mat. The interface palette never borrows from it.

## Typography

**Interface and figures:** Atkinson Hyperlegible Next (variable 200–800, self-hosted woff2 in `apps/web/app/fonts/`, Latin and Latin Extended), fallback `system-ui, "Segoe UI", Roboto, sans-serif`. Chosen for disambiguated letterforms for non-native readers. All numbers use tabular figures (`tabular-nums`, `[data-num]`, `.num`).

**Titles and long reading:** Literata (variable 400–900, self-hosted, Latin, Latin Extended and Vietnamese subsets), fallback `Georgia, Cambria, serif`. Used for the wordmark, page titles, the desk greeting, dialog titles, passages, prompts, essays and Vietnamese phrase translations (rendered with `lang="vi"`).

**Mono:** `ui-monospace` stack exists as `--font-mono` but has no durable use.

The type scale is fixed rem (no fluid type), ratio about 1.2: 0.8125 / 0.875 / 1 / 1.125 / 1.375 / 1.75 / 2.125rem, each with its own line height in `@theme`.

### Hierarchy
- **Page title** (Literata 600, 1.75rem on phones, 2.125rem from `sm`, -0.01em, balanced wrap): `PageHeader` h1, one per page.
- **Desk greeting** (Literata 600, 1.75rem at every width, white on the desk band): Overview only.
- **Dialog title** (Literata 600, 1.375rem): confirmation dialogs.
- **Reading** (Literata 400, `var(--reading-size)` default 1.0625rem, line-height 1.7, max 68ch, 0.9em between paragraphs): `.prose-reading` for passages, prompts and sample essays. Learners choose Small 1rem, Default 1.0625rem, Large 1.1875rem or Extra large 1.3125rem in Settings; stored as `atlas-reading-size` and applied before paint.
- **Source text** (Atkinson 400, 0.9375rem, 1.6, `white-space: pre-wrap`): `.source-text` for question groups and transcripts that keep the PDF layout.
- **Body** (Atkinson 400, 1rem, 1.6): default text, inputs (1rem, so iOS never zooms).
- **Body small** (Atkinson 400, 0.875rem): details, ledes in rows, notices, status lines.
- **Label** (Atkinson 700, 0.875rem): buttons, form labels, row titles at 1rem bold.
- **Section title** (Atkinson 700–800, 0.875–1rem, ink or shell, sitting on a 1–1.5px shell rule): `SectionTitle` and the Overview panel titles. Sentence case, never uppercase.
- **Figure** (Atkinson 800, 1.375–1.75rem, tabular): drawer counts, desk facts, due count, review score.
- **Caption** (Atkinson 400–700, 0.8125rem): units, dates, tags, figure captions, nav group labels.

### Named Rules
**The Two Faces Rule.** Literata for things you read (titles, passages, prompts); Atkinson for things you operate and count. Never set buttons, labels or figures in Literata, and never set long passages in Atkinson.

**The Tabular Rule.** Every number that can change (counts, timers, scores, dates in lists, question numbers) uses tabular figures so columns never move.

## Layout

- **Module:** 4px. Observed steps: 4, 6, 8, 10, 12, 14, 16, 24, 40px. Rows use 14px vertical padding (`py-3.5`), drawers 12px, cards 16px, column gaps 40px.
- **App frame (≥1024px, `lg`):** a sticky full-height forest sidebar of 15.5rem (248px) plus a fluid content column. Standard pages sit in `max-w-6xl` (72rem) with gutters 16 / 24 / 40px (`px-4 sm:px-6 lg:px-10`) and 24px / 40px top padding.
- **Overview:** draws its own full-bleed desk band (`shell-raised` with a faint 28px index-card ruling, `.desk-band`) holding greeting, a facts line (`dl` of tabular figures that each link to their list) and the one next-action desk card. Below, `max-w-7xl`, a two-column grid `minmax(0,1.6fr) / minmax(18rem,1fr)`: catalogue drawers left (2 columns, 3 from `sm`), Due for review and Recently right.
- **Filed lists:** `FiledRow` grid of shelf mark, title and detail, state, action (`auto / 1fr / auto / auto`); on phones state and action drop under the title in column 2.
- **Practice workspaces:** full-screen, no app shell. Sticky `WorkspaceBar` (min 56px), content in `max-w-[1600px]`. Two panes from `lg` (Reading/Listening 1:1, Writing 5:6), each pane scrolling independently; below `lg` the panes become a tablist (Passage / Questions, Task / Answer). Objective workspaces end in a sticky footer with question-number buttons and the submit action.
- **Phones (<1024px):** a 56px forest top bar with wordmark and a menu button opening the full nav in a right-hand modal `<dialog>` (min(20rem, 88vw)); fixed bottom tabs (Overview, Writing, Reading, Vocabulary, 56px tall, safe-area padded); content gets 96px bottom padding to clear them. Secondary filters fold behind one "Filters (n)" button (`MoreFilters`) below `sm`.
- **Breakpoints:** Tailwind defaults; `sm` 640px (grid widening, title size), `md` 768px (workspace footer row), `lg` 1024px (sidebar, split panes).
- **Scroll padding:** `scroll-padding-top: 4.5rem` and `scroll-padding-bottom: 7rem` keep focused elements clear of sticky bars (WCAG 2.2 focus not obscured).

## Elevation & Depth

The system is flat and tonal: depth comes from the forest shell against ivory stock, drawers (`drawer`) against paper, and cards (`surface`) against both. Hairline rules separate; shadows are rare and soft.

**Shadow Vocabulary**
- **Raised** (`--shadow-raised`: `0 1px 2px rgb(20 60 55 / 0.06), 0 4px 12px rgb(20 60 55 / 0.05)`; dark `0 1px 2px rgb(0 0 0 / 0.3), 0 6px 16px rgb(0 0 0 / 0.25)`): modal dialogs only.
- **Desk lift** (`0 2px 8px rgb(0 0 0 / 0.12)`): the desk card on the forest band, so the one next action reads as a card laid on the desk.
- **Flashcard** (`0 2px 6px rgb(0 0 0 / 0.06)`): the vocabulary review card.
- **Workspace bar:** `surface` at 85–95% opacity with `backdrop-blur-sm` while content scrolls under it.

### Named Rules
**The Flat Catalogue Rule.** Lists, drawers, rows, panels and tags carry no shadow. A shadow means "this sits on top of something": a dialog, the desk card, the flashcard.

## Shapes

- **Radii:** 3px (`sm`) for shelf marks, drawer labels, tags and chips; 6px (`md`, the default) for buttons, inputs, drawers, notices, plates, panels; 10px (`lg`) for the desk card, due panel, flashcard and dialogs; full for the due badge, the play button and readiness bars.
- **Borders:** 1px hairlines everywhere (`rule` between rows, `rule-strong` around inputs); brass `label-edge` at 1px on shelf marks and 1.5px on drawer labels; shell-coloured 1–1.5px rule under section titles; dashed `rule-strong` around empty states.
- **Readiness bar:** 5px tall, `rule` track, `primary` fill, fully rounded, with an `aria-label` percentage.
- **Nav active state:** a paper tab that runs off the sidebar's left edge (`rounded-r-md`, `mr-3`), so the current page reads as a card pulled from the drawer.

## Components

### Buttons (`Button`, `LinkButton`, `apps/web/components/ui.tsx`)
Bold, compact, rectangular with a 6px radius; 44px tall, 16px side padding, 0.875rem bold label, optional 16px icon at an 8px gap.
- **primary:** teal fill, white label, hover `primary-hover`. The one next action: Resume, Start review, Submit answers, Begin.
- **secondary (default):** surface fill, teal 1px border and label, hover teal tint. Everything else a learner may do.
- **quiet:** no border or fill, teal label, tint on hover. Tertiary and toolbar actions (zoom controls recolour it to `on-shell`).
- **danger:** surface fill, `wrong` label with 60% `wrong` border, hover wrong tint. Withdraw or destructive choices.
- **size sm:** 36px tall, 12px padding; grows to 44px on coarse pointers.
- **States:** focus 2px `focus` outline at 2px offset; disabled 50% opacity, not-allowed cursor; `busy` prepends a spinning icon and sets `aria-busy`.

### Page structure (`PageHeader`, `SectionTitle`)
`PageHeader`: optional back link (teal, chevron), Literata page title, muted lede, actions aligned right on wide screens. `SectionTitle`: bold h2 on a shell-coloured rule with a muted aside (counts, word totals).

### Shelf mark and filed row (`ShelfMark`, `FiledRow`, `apps/web/components/shelf.tsx`)
The signature component. A 24px × min 44px brass-edged surface label with the drawer code (`markFor()` maps areas to `AW1`, `GW2`, `S1–3`, `R·AC`, `R·GT`, `L`, `V·B2`, `LIB`, `PHR`, `S·T`) in bold shell-coloured tabular caps; `aria-hidden` because the row says the same in words. `FiledRow` puts it in front of a title (1rem bold, teal on hover), a muted detail, a right-aligned state and one action. Use it for any mixed list where each row is a destination: Overview Recently, History, Saved, question banks, papers.

### Catalogue drawer (Overview)
`drawer`-coloured body, 6px radius, 12px padding, hairline border that turns brass on hover; a brass-edged surface label (1.5px) with the drawer name; the live count as a figure with a muted unit ("ready of 935", "full papers · 277 positions"); a readiness bar when a ready/total split exists. Every drawer links to its filtered list.

### Desk card (Overview)
The one next action on the forest band: 10px radius, brass 60% border, desk lift shadow, shelf mark, bold title, muted detail, ochre-ink state ("In progress") and a primary button. Order of choice: open session, then due words, then least recent skill.

### Tags (`Tag`)
1px border, 3px radius, 0.8125rem bold, 1px × 6px padding. Use sparingly, only where the distinction matters.
- **warn:** "Reference only", "Not offered", "In progress". Ochre-ink on ochre tint.
- **ready:** teal ink on teal tint.
- **accent:** brass border on surface, ink text; examiner band of a marked sample.
- **correct / wrong:** always with a check or cross icon and the word.
- **plain:** muted ink with a faint border ("Unbanded").

### Notices and states (`Notice`, `Failure`, `Empty`, `Skeleton`, `RowsSkeleton`)
- **Notice info:** teal tint, 30% teal border, info icon; **Notice warn:** ochre tint, ochre-ink icon. Used for "Not assessed", expired or withdrawn sessions.
- **Failure:** `role="alert"`, wrong tint, alert icon (wifi-off when offline), bold title, plain message, a small "Try again" button.
- **Empty:** dashed border, icon, bold title, a sentence that teaches the next step, optional action. Never just "Nothing here".
- **Skeleton:** `surface-sunk` pulse in the shape of the content (rows, drawers, cards); `RowsSkeleton` has `role="status"` and a label.

### Inputs (`Input`, `Select`, `Label`, `MoreFilters`)
44px, surface, 1px `rule-strong` border, 6px radius, 1rem text, teal caret; focus turns the border teal and adds the focus outline; disabled 60%. `Label` is 0.875rem bold with an optional muted hint. Segmented choices (passage view, reading size) are radio groups styled as bordered labels with teal tint for the selected option.

### Navigation (`apps/web/components/shell.tsx`)
- **Sidebar:** forest shell, Literata wordmark, grouped links (Practice, Language, Your work) with muted caption-sized group labels, 40px items with 18px icons; active item is a paper tab with ink label and teal icon (`aria-current="page"`); hover `shell-raised`. Account name and Sign out at the foot.
- **Due badge:** ochre pill with `on-ochre` tabular count and a screen-reader "words due".
- **Mobile:** top bar, modal drawer `<dialog>` that returns focus to the menu button, bottom tabs with teal active state.
- **Skip link:** "Skip to content" appears on focus.

### Practice chrome (`apps/web/components/practice/*`)
- **WorkspaceBar:** sticky translucent surface bar with a 40px close ("Leave practice (your draft is kept)"), truncated title and detail, timer and extra controls.
- **StudyTimer:** `role="timer"`, tabular clock with timer icon; counts down from a suggested length, then keeps counting as "+mm:ss" on ochre tint with "over suggested time". Never red, never stops the learner.
- **SaveStatus:** `role="status"` polite live region; idle/dirty/saving muted, saved teal with a check, error `wrong` with alert icon and "Kept on this device; retrying", offline ochre-ink with cloud-off icon.
- **ConfirmDialog:** native modal dialog, 10px radius, raised shadow, `shell/50` backdrop, Literata title, "Keep working" secondary plus primary confirm.
- **AudioPlayer:** 44px round teal play/pause, 40px rewind/forward icon buttons, native range with teal accent, tabular time, speed button; status line goes `wrong` on error.
- **Question-number strip:** small bordered buttons in the sticky footer; unanswered ones carry a faint underline; "n of N answered" in tabular figures.
- **Review:** objective results show correct/incorrect tags with icons, counts as figures; Writing and Speaking open with a "Not assessed" notice and link examiner-marked samples and band descriptors. For AI-beta learners the Writing review then offers an AI assessment (see Estimated AI bands).

### Estimated AI bands (`apps/web/components/ai/report.tsx`, `/assessments/methodology`)
Added for Phase 5 (owner decision, 2026-12-19). An AI assessment may show estimated bands only under these rules.

**Allowed**
- Estimated band for one Writing task, and estimated bands per criterion.
- Estimated Speaking practice band, only when every criterion could be assessed from the evidence (otherwise "—" with the reason).
- A complete Writing or Speaking component estimate only when the evidence covers the whole component (both Writing tasks; all three Speaking parts), and labelled as such.
- Official examiner bands, only from published marked samples, labelled "Examiner band".

**Required presentation**
- Every AI report opens with the disclosure "This assessment is an AI-generated learning estimate, not an official IELTS examiner score." (ochre-edged aside, ink text), the known scoring tendency, and a link to the methodology page.
- Labels keep the sources apart: "Consolidated estimated task band", "Google Gemini: independent estimate", "Local Qwen: independent estimate", "Examiner band". Never mix an AI estimate with an examiner band in one figure.
- A band is always shown with its criterion rationale, quoted evidence and limitations; the methodology page carries the calibration figures (sample size and signed bias by band range and task).
- The band figure uses the Figure style (Literata 600, tabular); no colour coding by band, no gauges, no confidence percentages.

**Not allowed**
- AI estimates presented as, or next to wording that implies, an official IELTS result.
- Invented scores, fabricated history or trend lines, or progress figures not computed from real assessments.
- Pronunciation bands from text alone (the transcript-only reviewer must return "not assessed").
- A full component band from one task or one answer without an explicit qualification.
- Confidence meters, "accuracy" claims, or treating agreement between AI reviewers as proof.
- A band without its supporting feedback.

### Plate (`apps/web/components/plate.tsx`)
A bordered figure (`rule-strong` 60%, surface, 8px padding, 6px radius) for any foreign visual. The image sits on a white mat, max 70vh, with an "Enlarge" chip (shell 85%) on hover or focus that opens a full-screen forest zoom dialog (50–400%). Unavailable visuals show an icon and an honest sentence instead of a broken image. Rendered PDF pages (`pages-viewer.tsx`) use the same plate.

### Save toggle (`SaveButton`, `apps/web/components/bookmark.tsx`)
40px bordered toggle with `aria-pressed`; unsaved muted with teal hover, saved brass-edged ochre tint with a filled bookmark and "Saved".

## Do's and Don'ts

### Do:
- **Do** use role tokens (`bg-surface`, `text-ink-muted`, `border-label-edge`) and keep light and dark values paired in `globals.css`.
- **Do** keep one filled primary (#267a73) button per screen, on the next action.
- **Do** put a shelf mark in front of any row that represents a filed item, and use `markFor()` for the code.
- **Do** label reference-only material with a warn tag ("Reference only", "Not offered") and give it no practice action.
- **Do** show "Not assessed" on Writing and Speaking practice results and point to examiner-marked samples and official descriptors; an AI estimate appears only in an AI assessment, under the Estimated AI bands rules.
- **Do** render every changing number with tabular figures and make every count a link to its list.
- **Do** ship correct, wrong, timer and save states with an icon and words.
- **Do** keep interactive targets 44px (`min-h-11`); `size="sm"` controls (36px) must grow with `pointer-coarse:min-h-11`.
- **Do** put long reading in `.prose-reading` so it follows the learner's reading size and stays within 68ch.
- **Do** mark Vietnamese text with `lang="vi"` so Literata's Vietnamese subset is used.
- **Do** show foreign visuals only inside a `Plate`.
- **Do** verify new routes with axe in light and dark (current baseline: 13 routes light, 6 dark, 0 violations).

### Don't:
- **Don't** show a Writing or Speaking band that is neither an examiner's published band nor a labelled AI estimate with its evidence (see Estimated AI bands); never show streaks or any progress number that is not computed from real sessions.
- **Don't** set ochre (#c39b59) or label-edge (#b58c48) as text on paper; use `ochre-ink` (#8a5a12).
- **Don't** use teal for headings, categories or decoration.
- **Don't** use red or alarming colour for the timer; time over is ochre and informational.
- **Don't** add KPI tiles, gradient cards, hero metrics or decorative illustrations.
- **Don't** add uppercase kickers or eyebrows above titles; section titles are sentence case on a rule.
- **Don't** put shadows on rows, drawers, tags or panels.
- **Don't** set passages in the interface face or controls in Literata.
- **Don't** add motion beyond 150ms colour and opacity transitions, spinners and skeleton pulses; all of it collapses under `prefers-reduced-motion`.
- **Don't** hard-code counts; every number comes from the live catalogue or the learner's sessions.

## Accessibility

Verified on the shipped build: WCAG 2.2 AA via axe on 13 routes in light and 6 in dark, 0 violations.

- **Contrast (light):** ink/paper 12.94, ink-muted/paper 5.66, primary-ink #1f6660/paper 6.06, white on #267a73 5.10, on-shell/shell 10.26, ochre-ink/paper 5.33, on-ochre/ochre 6.75. **Dark:** ink 14.28, ink-muted 7.82. Chart-1 (#008a7e light, #22b3a4 dark) validated with the dataviz palette validator.
- **Focus:** global `:focus-visible` 2px `focus` outline, 2px offset; radio groups styled as labels show the ring with `has-[:focus-visible]`. Scroll padding keeps focus clear of sticky bars.
- **Targets:** 44px by default; compact controls grow to 44px on coarse pointers.
- **Motion:** `prefers-reduced-motion: reduce` collapses all animation and transition durations to 0.01ms and disables smooth scrolling.
- **Semantics:** skip link; `aria-current` on nav; native `<dialog>` for menu, zoom and confirmation, with focus returned; `role="timer"`, `role="status"` live save state, `role="alert"` failures; readiness bars are `role="img"` with a percentage label; decorative icons and shelf marks are `aria-hidden`.
- **Reading:** learner-selectable reading size up to 1.3125rem, applied before paint; inputs at 1rem.
