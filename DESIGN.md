---
name: IELTS Atlas
description: A private IELTS study app shaped like a passport, where a midnight-green cover holds the learner's real data and every finished practice earns an inked stamp.
colors:
  paper: "#f4f2ea"
  surface: "#fbfaf5"
  surface-raised: "#ffffff"
  surface-sunk: "#ebe8dd"
  surface-hover: "#f0eee4"
  ink: "#13221c"
  ink-muted: "#4a5a53"
  ink-faint: "#5f6e67"
  rule: "#dcd8ca"
  rule-strong: "#8a8a7b"
  cover: "#0c1d18"
  cover-raised: "#15302a"
  cover-line: "rgb(255 255 255 / 0.09)"
  on-cover: "#e8f0eb"
  on-cover-muted: "#a3b9ae"
  foil: "#2fcf9c"
  primary: "#10805f"
  primary-hover: "#0b6a4e"
  primary-ink: "#0b6a4e"
  on-primary: "#ffffff"
  primary-tint: "#dcefe6"
  focus: "#0b6a4e"
  correct: "#1f6f43"
  correct-tint: "#dff0e4"
  wrong: "#a3241b"
  wrong-tint: "#f8e3df"
  warn: "#8a5a12"
  warn-tint: "#f6e9cf"
  info: "#22629a"
  info-tint: "#e0ecf7"
  writing: "#e8a33f"
  writing-ink: "#8f520b"
  writing-tint: "#fbefd9"
  speaking: "#ec7a6f"
  speaking-ink: "#ad3c32"
  speaking-tint: "#fbe4e0"
  reading: "#1fae83"
  reading-ink: "#0d6f51"
  reading-tint: "#dcf1e8"
  listening: "#4f95d4"
  listening-ink: "#215f96"
  listening-tint: "#e0ecf7"
  vocabulary: "#a3c955"
  vocabulary-ink: "#4f6a14"
  vocabulary-tint: "#edf5d6"
  textbook: "#d4a656"
  textbook-ink: "#805310"
  textbook-tint: "#f5ead2"
  ai: "#6b70e8"
  ai-ink: "#4a4dc4"
  ai-tint: "#e7e8fd"
  chart-grid: "#e2ded1"
  exam-bg: "#ffffff"
  exam-bar: "#ececea"
  exam-rule: "#d3d3d0"
  exam-rule-strong: "#8f8f8b"
  exam-ink: "#121212"
  exam-muted: "#50504c"
  exam-accent: "#1f4f8f"
  exam-on-accent: "#ffffff"
  exam-warn: "#6b4200"
  exam-warn-bg: "#fbe7bd"
  exam-mark: "#ffe680"
  exam-note: "#cfe2ff"
typography:
  passport-name:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  band-seal:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "2.75rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.025em"
  page-title:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 800
    lineHeight: "2.6rem"
    letterSpacing: "-0.025em"
  figure:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "2rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  heading:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 800
    lineHeight: "1.9rem"
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 800
    lineHeight: "1.75rem"
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  reading:
    fontFamily: "Literata, Georgia, Cambria, serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.7
  control:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: "1.375rem"
  caption:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  cover-label:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    letterSpacing: "0.14em"
  stamp-code:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "0.08em"
  seal-label:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 800
    letterSpacing: "0.14em"
  stamp-date:
    fontFamily: "Manrope, system-ui, Segoe UI, Roboto, sans-serif"
    fontSize: "0.5625rem"
    fontWeight: 800
    letterSpacing: "0.06em"
  machine-line:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    letterSpacing: "0.18em"
  exam-text:
    fontFamily: "Arial, Helvetica, Liberation Sans, Nimbus Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.75
rounded:
  sm: "6px"
  md: "10px"
  lg: "16px"
  2xl: "16px"
  xl: "22px"
  full: "9999px"
  exam: "3px"
spacing:
  row: "14px"
  card: "16px"
  card-wide: "20px"
  section: "48px"
  page-x: "40px"
  container: "90rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.control}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.primary-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.primary-tint}"
  button-quiet:
    textColor: "{colors.primary-ink}"
    typography: "{typography.control}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.wrong}"
    typography: "{typography.control}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  next-entry-button:
    backgroundColor: "{colors.foil}"
    textColor: "{colors.cover}"
    rounded: "{rounded.xl}"
    padding: "0 20px"
    height: "48px"
  input:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "44px"
  tag:
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.md}"
    padding: "1px 6px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "16px"
  stamp:
    textColor: "{colors.reading-ink}"
    typography: "{typography.stamp-code}"
    rounded: "{rounded.xl}"
    size: "64px"
  shelf-mark:
    backgroundColor: "{colors.reading-tint}"
    textColor: "{colors.reading-ink}"
    rounded: "{rounded.md}"
    padding: "0 6px"
    height: "28px"
  nav-link:
    textColor: "{colors.on-cover-muted}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "40px"
  nav-link-active:
    textColor: "{colors.on-cover}"
  top-bar:
    backgroundColor: "{colors.cover}"
    textColor: "{colors.on-cover}"
    height: "64px"
  exam-button:
    backgroundColor: "{colors.exam-accent}"
    textColor: "{colors.exam-on-accent}"
    typography: "{typography.exam-text}"
    rounded: "{rounded.exam}"
---

# Design System: IELTS Atlas

## Overview

**Creative North Star: "The Study Passport"**

The learner's IELTS journey is a passport. A midnight-green cover carries the shell and the Overview's data page (name, module, target band, exam date, this week, words due), lit by emerald foil and fine guilloche line-work. The pages behind it are warm ivory security paper in light mode and midnight paper in dark mode. Every finished practice is an ink entry stamp in that skill's colour; a skill with no finished practice shows an empty dashed frame. Stamps record facts, never streaks or predictions.

The system refuses two things the owner rejected: the KPI-card SaaS dashboard, and the cream-paper serif card catalogue it replaces. Interface type is Manrope (extra-bold headings, tight tracking, tabular figures). Literata returns only for long reading. Depth comes from soft ambient shadows and the dark cover against light pages, not from heavy borders.

Practice screens sit outside the passport on purpose. The exam frame copies the computer-delivered IELTS test (neutral palette, Arial/Helvetica test face, blue accent, the test's own text-size and colour options) so learners practise on the screen they will meet on test day.

**Key Characteristics:**
- Midnight-green cover in both themes; ivory or midnight pages that switch with the theme.
- Seven skill inks, each with a fill, a text-safe ink and a tint.
- Rotated, double-ruled, dated stamps driven only by completed sessions.
- Manrope for interface and figures, Literata for passages, a plain test face inside the exam frame.
- Dense lists of filed rows with a shelf-mark stamp, title, detail, state and one action.

## Colors

A deep forest cover with one emerald foil highlight, quiet ink-on-paper neutrals, and seven saturated skill inks that only ever mark what they belong to. Light values are in the frontmatter; dark values are in `apps/web/.impeccable/design.json` (`colorMeta.*.dark`) and in `apps/web/app/globals.css` under `:root.dark`.

### Primary
- **Forest Emerald** `primary` (#10805f; dark #22b98b): primary buttons, links and selected states on the pages. Text links and quiet buttons use **Deep Emerald** `primary-ink` (#0b6a4e; dark #4fd3a8), which is also the focus ring.
- **Emerald Foil** `foil` (#2fcf9c in both themes): highlights on the cover only: the logo ring, the active nav pill (15% fill with a 45% inset line), and the next-entry button with its glow.

### Neutral
- **Security Paper** `paper` (#f4f2ea; dark #0a1411): the page background, with the faint guilloche field on the Overview.
- **Surfaces** `surface` (#fbfaf5), `surface-raised` (#ffffff), `surface-sunk` (#ebe8dd), `surface-hover` (#f0eee4); dark #0f1d19 / #142722 / #07100d / #17302a: cards; popovers and menus; wells and skeletons; row hover.
- **Ink** `ink` (#13221c), `ink-muted` (#4a5a53), `ink-faint` (#5f6e67); dark #e6efe9 / #a7b8af / #85988e: text, secondary text, empty stamp frames and quiet labels.
- **Rules** `rule` (#dcd8ca) and `rule-strong` (#8a8a7b); dark #1f342d / #52695f: hairlines between rows; field borders and hover borders.
- **Midnight Cover** `cover` (#0c1d18), `cover-raised` (#15302a); dark #060e0b / #10221c: top bar, phone tab bar, drawer, sign-in panel, passport spread. Text on it is `on-cover` (#e8f0eb) and `on-cover-muted` (#a3b9ae); separators are `cover-line` (white at 9%, 7% in dark).

### Skill inks
Each skill has three roles: the bare name is a fill or chart colour, `-ink` is text-safe on the page, `-tint` is a background.
- **Amber Writing** (#e8a33f / ink #8f520b / tint #fbefd9; dark #f1b85b / #f4c77a / #2e2412)
- **Coral Speaking** (#ec7a6f / #ad3c32 / #fbe4e0; dark #f2867b / #f6a39a / #361b19)
- **Emerald Reading** (#1fae83 / #0d6f51 / #dcf1e8; dark #1fb789 / #4fd3a8 / #0e2e24); also `chart-1`.
- **Ocean Listening** (#4f95d4 / #215f96 / #e0ecf7; dark #6aa8e0 / #8cc0ee / #112638)
- **Lime Vocabulary** (#a3c955 / #4f6a14 / #edf5d6; dark #b7d96b / #c9e48b / #222d10): words, due counts, the due badge on the cover.
- **Ochre Textbook** (#d4a656 / #805310 / #f5ead2; dark #d9ad62 / #e2bf82 / #2f2413): textbooks, courses, Workbook, library items.
- **Periwinkle AI** (#6b70e8 / #4a4dc4 / #e7e8fd; dark #818cf8 / #a5adff / #1c1f3d): AI estimates, seals and disclosures only.

States: `correct` (#1f6f43), `wrong` (#a3241b), `warn` (#8a5a12), `info` (#22629a), each with a `-tint`; dark values lighten for contrast (#7cc58f, #f08a80, #f1c27a, #8cc0ee).

### Named Rules
**The Ink Belongs Rule.** A skill ink appears only on things that belong to that skill: its stamp, its shelf mark, its visa, its chart. Periwinkle never marks anything that is not AI output.

**The Cover Is Always Night Rule.** The cover stays midnight in both themes, so anything drawn on it uses the dark-theme ink values (for example Writing #f4c77a, AI #a5adff) whatever the page theme. Fills such as `ai` on the cover are for marks only, not text.

**The Legacy Alias Rule.** `shell`, `shell-raised`, `on-shell`, `on-shell-muted`, `ochre`, `ochre-ink`, `ochre-tint`, `drawer`, `label-edge`, `desk-card`, `on-ochre` and `shadow` exist in `globals.css` only so unmigrated code still renders. They map onto `cover`, `writing` / `warn`, `surface-sunk`, `textbook`, `surface-raised` and `shadow-1`. No new code uses them.

## Typography

**Interface and display: Manrope** (variable 400–800, self-hosted with latin, latin-ext and Vietnamese subsets, `font-display: swap`), fallback system-ui, Segoe UI, Roboto. A geometric grotesque that keeps Vietnamese diacritics intact and reads like an official document.
**Long reading: Literata** (variable 400–900, normal and italic, same three subsets), fallback Georgia, Cambria. Used for passages, prompts, sample answers, the annotated essay, dictionary definitions and Vietnamese glosses.
**Machine line: ui-monospace**, used once, for the passport's machine-readable line.
**Exam frame: Arial, Helvetica, Liberation Sans, Nimbus Sans**, only inside `.exam`.

The scale is fixed rem with a ratio of about 1.2 (xs 0.8125, sm 0.875, base 1, lg 1.125, xl 1.375, 2xl 1.75, 3xl 2.125rem). Operate surfaces do not use fluid type. Numbers use `tabular-nums` (`data-num`, `.num`).

### Hierarchy
- **Passport name** (800, 2rem, 2.5rem at sm, 2.75rem at lg; line-height 1.1; -0.03em): the learner's name on the data page only.
- **Band seal** (800, 2.75rem, line-height 1, tight): the AI estimate inside its seal.
- **Page title** (800, 1.75rem rising to 2.125rem at sm, tight, balanced wrap): `PageHeader` h1.
- **Figure** (800, 2rem, or 1.625rem on stamp cards; line-height 1; tabular): live counts.
- **Heading** (800, 1.375rem, tight): Overview section headings such as "Visa pages". Visa titles use 700 at 1.375rem.
- **Section title** (800, 1.125rem, tight, over a hairline rule): `SectionTitle`.
- **Body** (400, 1rem, line-height 1.6): default text. Row titles use 700.
- **Reading** (Literata 400, 1.0625rem by default via `--reading-size`, line-height 1.7, max 68ch, 0.9em between paragraphs): `.prose-reading`.
- **Control** (700, 0.875rem): buttons and field labels. Top-bar links use 600.
- **Caption** (400, 0.8125rem / 1.25rem): details, units, stamp-card notes. Tags use 700.
- **Cover label** (700, 0.6875rem, 0.14em, uppercase, `on-cover-muted`): the passport's field labels (Target, Exam date, This week, Words due) and the Learner and Next entry headers. The due badge uses the same 0.6875rem at 800.
- **Stamp code** (800, 0.6875rem, 0.08em): WRITE, SPEAK, READ, LISTEN, WORDS inside stamps; 0.625rem in the smaller Progress stamps.
- **Seal label** (800, 0.625rem, 0.14em): "AI ESTIMATE" under the band, and the series line on a typographic textbook cover.
- **Stamp date** (800, 0.5625rem, 0.06em): the date inside a stamp. The "FEEDBACK IN REVIEW" stamp uses 0.5625rem at 0.1em.
- **Machine line** (mono, 0.8125rem, 0.18em, aria-hidden): built from real data.
- **Exam text** (Arial, 1rem, line-height 1.75, max 75ch): `.exam-passage`. The exam header context line is 0.875rem bold.

### Named Rules
**The Two Faces Rule.** Manrope runs the interface; Literata appears only where the learner reads for longer than a line. Headings are never set in Literata.

## Layout

- Container: `max-w-[90rem]`, centred, horizontal padding 12 / 24 / 40px (px-3, sm:px-6, lg:px-10).
- Overview: the passport spread is a two-column grid at lg (data page, next-entry page) and one column below. Stamps sit in two columns on phones and five at lg. Below them a 1.55fr / 1fr split puts the question bank beside the due panel and recent entries, with 48px between blocks.
- Lists: filed rows in a grid of mark, title and detail, state, action; 14px vertical padding; hairline dividers.
- Report: from xl the annotated essay (max 65ch) and its notes rail sit side by side (`minmax(0,65ch) minmax(18rem,1fr)`), so the evidence hangs beside the essay.
- Shell: sticky cover top bar, 56px, 64px at lg. The full desktop nav appears only when the header container is at least 66rem wide (a container query in rem, so 200% text falls back to the drawer). Phones get a five-tab cover bar at the bottom with safe-area padding. Scroll padding keeps focus clear of the bars (4.5rem top, 7rem bottom).
- Touch targets: 44px minimum (`min-h-11`). Small buttons are 36px but grow to 44px on coarse pointers.

## Elevation & Depth

Layered and ambient. Cards rest on a soft two-part shadow; the passport spread floats on a long, deep drop. Depth also comes from the dark cover against light pages and from the guilloche texture.

**Shadow Vocabulary**
- `shadow-1` (`0 1px 2px rgb(12 29 24 / 0.06), 0 2px 6px rgb(12 29 24 / 0.05)`): resting cards, stamp cards, seals, row containers.
- `shadow-2` (`0 1px 2px rgb(12 29 24 / 0.06), 0 14px 30px -14px rgb(12 29 24 / 0.28)`): card hover, popovers.
- `shadow-3` (`0 30px 60px -28px rgb(6 18 14 / 0.55)`): the passport spread, top-bar menus.
- Primary button: an inset top highlight plus an emerald under-glow (`0 1px 0 rgb(255 255 255/0.18) inset, 0 6px 16px -8px rgb(16 128 95/0.7)`).
- Foil glow on the cover: next-entry button `0 0 28px rgb(47 207 156/0.4)` (0.55 at 36px on hover); logo ring `0 0 16px rgb(47 207 156/0.55)`.
The dark theme deepens all three shadows to black at 0.25–0.8.

**Guilloche:** a fine repeating radial ring (`--guilloche`, a 1px line every 9px, emerald at 7% in light and 6% in dark) on the Overview pages and the passport pages. `.cover` adds an emerald foil glow at the top right and a faint periwinkle glow at the bottom left.

**Motion:** `--dur-1` 150ms (hover, press), `--dur-2` 220ms (small reveals), `--dur-3` 420ms (entrance), easing `--ease-out` cubic-bezier(0.16, 1, 0.3, 1). The passport spread and stamp cards rise in once (`.rise`: 10px up and fade, staggered 60ms by `--i`). Earned stamps use the brief stamp-in entrance. Stamp cards lift 2px on hover and their stamp turns from −8° to −4°. Under `prefers-reduced-motion: reduce` every animation and transition drops to 0.01ms.

### Named Rules
**The Quiet Texture Rule.** Guilloche is decoration at single-digit opacity and never sits behind long reading.

## Shapes

- Radii: 6px (`sm`); 10px (`md`: tags, shelf marks, skeletons); 16px (`lg` and `2xl`: cards, fields, panels, empty and failure states); 22px (`xl`: buttons, menus, notices, stamps, the next-entry button; `rounded-[1.375rem]` on the passport spread); full (nav pills, icon buttons, badges, seals).
- Borders: a hairline `rule` between rows and around cards; `rule-strong` on fields. Empty states use a dashed `rule-strong` border at 60%.
- Stamps: skill stamps rotate −8° (−4° on hover), the review stamp −12°; borders are 2.5px solid or 3px double in the skill ink at 55–80%. An unstamped skill is a dashed, unrotated frame in `ink-faint`.
- Seals: circular, with a 3px double border in `ai-ink` and a larger faint ring bleeding off the panel corner.
- The exam frame keeps square-ish 2–5px corners, like the test.

## Components

**Buttons** (`apps/web/components/ui.tsx`): solid, rounded, confident. 44px high, 16px side padding, 22px radius, 0.875rem bold. Variants: primary (emerald fill, white text, inset highlight and emerald glow; hover deepens to `primary-hover`), secondary (raised surface, `primary-ink` text, emerald border at 70%; hover tints), quiet (text only; hover tints), danger (surface, `wrong` text, `wrong` border at 60%; hover `wrong-tint`). Disabled is 50% opacity; busy shows a spinning icon and sets `aria-busy`. Background, border and shadow transition over 150ms.

**Next-entry button** (Overview): the one primary action on the cover. Foil fill, cover-coloured text, 48px high, 20px padding, a foil glow that brightens on hover.

**Tags**: small factual labels, used sparingly. 10px radius, 1px border, 0.8125rem bold. Tones: plain, ready (emerald), warn, accent (textbook ochre), correct, wrong.

**Fields**: 44px high, 16px radius, `rule-strong` border on `surface-raised`, 1rem text. Focus turns the border emerald and draws the 2px focus outline. Labels are 0.875rem bold with an optional muted hint.

**Selects** stay native, so a phone shows its own picker. `Select` draws its own arrow with the `select-arrow` utility, 14px from the edge, with room for it in the padding. Never use a bare `<select>`; `scripts/ui-registry.mjs` counts them.

**Boxes that open** (`<details>`) use the `disclose` utility on `<summary>`: the arrow stands at the end of the row and turns. Inline ones use `Disclosure`.

**Wide tables** sit in `WideTable` (admin: `Table`): the frame scrolls, takes the focus and has a name. **Tracks** that scroll sideways fade at the edge with more (`scroll-fade-x`) and open with the current item in view (`showCurrent`).

**Long lists** show the first few entries and a button for the rest, which moves the focus to the first new one.

**Cards and stamp cards**: `surface`, hairline border, 16px radius, `shadow-1`. Stamp cards (at least 11.5rem high) carry a 64px stamp, a live figure at the top right, the skill name and its unit. On hover they lift 2px with `shadow-2` and a stronger border.

**Shelf mark**: a 28px inked stamp code (AW1, S2, R·AC, L, V, LIB…) in its skill's ink, tint and 55% border, with a 1.5px border, 0.8125rem extra-bold, 0.04em tracking. `inkFor(mark)` picks the ink. It leads every filed row.

**Filed row**: shelf mark, title (bold, `primary-ink` on hover) and detail, state, one action. This is the dense list unit for Overview, History, Saved and the question banks.

**Passport spread** (signature): the data page (cover gradient, guilloche, cover-label fields, passport name, machine line) beside the next-entry page (a visa in the suggested skill's cover-side ink with the next-entry button, plus the "FEEDBACK IN REVIEW" stamp while AI feedback is pending). 22px radius, `shadow-3`, a white ring at 7%.

**AI band seal and report** (`apps/web/components/ai/report.tsx`): a periwinkle panel (`ai-tint` at 60%, `ai-ink` border at 25%) holding a 112px double-ruled seal with the band and "AI ESTIMATE". `BandScale` is a thin track filled in `ai`, with each reviewer's band marked as a dot, so both reviewers' scores and their agreement tag show side by side. `AIDisclosure` is an `ai-tint` aside with a 4px `ai-ink` left rule.

**Notices, empty and failure states**: Notice is info in emerald tint or warn in warn tint, with a 22px radius. Empty teaches the next step with an icon or a decorative illustration (`passport-desk`, `book-stack`, `alt=""`). Failure uses `wrong-tint` with a retry button and says plainly when the learner is offline.

**Navigation** (`apps/web/components/shell.tsx`): a cover top bar with the foil-ring logo, Overview and Study links as 40px pills (`on-cover-muted`, white at 6% on hover), Resources and You disclosure menus (`surface-raised`, 22px radius, `shadow-3`), notifications and the account menu. Active link: foil at 15% with a 45% foil inset line. The vocabulary due count is a lime badge. Narrow widths open a cover drawer; phones get the bottom tab bar.

**Word look-up** (`apps/web/components/words/*`): a `surface-raised` card beside the selected word (23rem, 16px radius, `shadow-2`), or a sheet at the bottom on phones. The word, its Vietnamese with Google's mark, then the simple meaning; Close and "Open in Cambridge" never scroll away, and the card never lies over the word it explains. Google's mark is its own file on a white ground in both themes; a corrected text has the words "Corrected by Atlas" there and no mark. In a passage the word stands inside the Highlight menu in the exam frame's colours, on the far side of the buttons, so that they do not move.

**Walkthrough** (`apps/web/components/walkthrough/*`): one element of the real page stays lit inside a 2px foil line, 16px radius; everything else lies under one deep green shade (`rgb(4 14 11 / 0.66)`) in both themes, also over the exam frame. The card is `surface-raised`, 23rem, 16px radius, `shadow-3`: a segmented progress line, a title, one or two short sentences, "2 of 5", then Back and Next. It stands beside the light, and on phones it is a sheet at the bottom, or at the top when the light is low. Light and card glide together to the next element (`--dur-3`); that is the only motion. Example screens carry an "Example" tag in their top bar and on the card the whole time.

**Resources** (`apps/web/components/resources/*`): a textbook without a real cover image gets a plain typographic cover in the textbook ink, never invented art. Shelf, reader, course outline and Workbook use the same cards, rows and tokens.

**Exam frame** (`apps/web/components/exam/*`): `.exam` scopes its own palette: white background, #ececea bar, #d3d3d0 rules, #121212 ink, #1f4f8f accent, and #ffe680 highlight and #cfe2ff note marks drawn with the CSS Custom Highlight API. The dark theme switches to neutral greys with a #8fb6ec accent. Learner settings mirror the test: text size standard, large (zoom 1.15) and extra large (1.3); contrast black on white, white on black and yellow on black (#ffeb3b). The header is 56px with context, a centred clock, Leave, Settings, Help and Volume. On a screen lower than 30rem (a phone on its side) the page scrolls as a whole under a sticky header and footer.

## Do's and Don'ts

### Do:
- **Do** use the semantic roles in `globals.css` (`ink`, `surface`, `primary`, `writing-ink`…), never raw colours.
- **Do** stamp a skill only when the learner has completed practice in it, and date the stamp from the session.
- **Do** show only real data: live catalogue counts, the learner's own sessions, the vocabulary schedule and assessment records. Missing data gets a teaching empty state or a set-it-up link ("Set a target", "Add your date").
- **Do** label every AI band "AI ESTIMATE" in periwinkle, and keep the calibration notice and "Estimated assessment time: 5–15 minutes." exactly.
- **Do** put practice inside the exam frame, which mirrors the computer-delivered IELTS test, including its text sizes and colour options.
- **Do** check every text pair at WCAG AA 4.5:1 in both themes and keep targets at 44px.
- **Do** respect `prefers-reduced-motion`: every animation and transition drops to 0.01ms.

### Don't:
- **Don't** show AI estimates on the Progress page; it is built only from the learner's own sessions and reviews.
- **Don't** invent progress, bands, streaks, predictions, stamps or cover art.
- **Don't** use the legacy aliases (`shell`, `ochre`, `drawer`, `label-edge`, `desk-card`) in new code.
- **Don't** bring the passport palette, Manrope or the skill inks into the exam frame, or the test face out of it.
- **Don't** use a skill ink for anything outside its skill, or periwinkle for anything that is not AI.
- **Don't** set guilloche behind long reading or raise its opacity above single digits.
- **Don't** put small uppercase kicker lines above titles; uppercase tracked labels are reserved for passport fields, stamps and seals.
- **Don't** use motion to convey information.

## Learning resources

Use the TB shelf mark for the commercial catalogue. Separate guided book study from the original Atlas programmes. Jackets use the cover surface with a foil series label, the book title and its level. Physical page numbers always come from the selected document. Reader controls follow the approved page list even where it skips numbers. Keep response controls and private notes on calm paper surfaces. The sign-in study passport uses the Atlas orbit and wordmark.
