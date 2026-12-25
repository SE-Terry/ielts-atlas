# Walkthrough Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spotlight tours of every learner screen, opened from "You" → "Walkthrough", and a skippable "First steps" tour the first time a learner signs in.

**Architecture:** Tours are data (`lib/walkthrough/tours.ts`): each step names a `data-tour` marker in the pages. A provider at the root of the web app keeps the running tour while pages change; one native modal `<dialog>` draws the light and the card, so the page behind is inert. Screens that need a session (practice, exams, reports) are shown by an example route that renders the app's own components with invented data from a closed query cache.

**Tech Stack:** Next 16 App Router, React 19, Tailwind 4, TanStack Query 5, lucide-react, vitest, Playwright, axe. No new dependency.

**Spec:** docs/superpowers/specs/2026-12-26-walkthrough-design.md

## Global Constraints

- No database, contract or API change. No new dependency.
- A tour makes no request other than GET, and writes nothing to localStorage except its own marks.
- Only "First steps" opens by itself: once per account and device, only while the account is empty.
- 3 to 6 steps in a tour. A step is shown only when its element is on the screen; the count is the number really shown.
- Example screens carry the words "Example" and "not your work" all the time, use invented text only (public repository), and show no band that is not labelled "AI ESTIMATE".
- Semantic tokens only; the exam frame is not restyled; 44px touch targets; WCAG 2.2 AA; reduced motion respected; nothing told by motion or colour alone.
- Plain English in all learner text. Use the names the screens use.
- Tests use the isolated browser stack only.

## Review Focus

1. The learner presses 1–4 or Space during the tour of the flashcards: no card is revealed or graded (Task 6 test).
2. The first tour must not cover the app for a learner who already works with it, or come back after Skip and a reload (Task 5 test).
3. A page that is empty, closed or slow: no light on nothing; the tour says the screen has nothing to show and can be closed (Tasks 3 and 6 tests).
4. The browser's Back button or a link during a tour: the light goes away with the page (Task 3 test).
5. A phone held upright or sideways, or text at 200%: the card stays inside the window with its buttons reachable (Tasks 2 and 6 tests).

---

### Task 1: Tours, marks and lookup as data

**Files:** Create `apps/web/lib/walkthrough/tours.ts`, `apps/web/lib/walkthrough/marks.ts`. Test `apps/web/test/walkthrough.test.ts`.

**Interfaces — Produces:**
```ts
type Feature = "ai" | "tutor" | "speakingAudio";
type Target = { at: string; title?: string; text?: string };
type Step = { at: string; title: string; text: string; or?: Target[]; press?: string };
type Tour = { id: string; title: string; about: string; page: RegExp; open: string | Find; steps: Step[]; needs?: Feature; example?: true };
type Section = { id: string; title: string; about: string; tours: Tour[] };
type Find = { from: string; to: (id: string) => string; none: string };  // GET `from`, first row's id
const SECTIONS: Section[]; const TOURS: Tour[]; const FIRST = "first-steps";
tourById(id): Tour | undefined; tourForPath(path): Tour | undefined; offered(sections, features): Section[];
markKey(email): string; readMarks(key): Record<string, string>; mark(key, id): void;
```

- [ ] Write failing tests: ids unique; 10 sections; 3–6 steps each; every `at`/`or.at`/`press` occurs as `data-tour="…"` in `app/` or `components/`; every learner page route under `app/(learning)` has a tour whose `page` matches it; `tourForPath("/writing")` ≠ `tourForPath("/writing/x")`; `offered` leaves out tours whose feature is off; `markKey` differs by account and does not contain the address.
- [ ] Run `pnpm --filter @atlas/web test`: fails. Implement. The marker test passes only after Task 4.
- [ ] Commit `feat(walkthrough): the tours as data`.

### Task 2: Where the light and the card go

**Files:** Create `apps/web/lib/walkthrough/place.ts`. Test in the same test file.

**Interfaces — Consumes** `Box` from `lib/words.ts`. **Produces** `lit(target: Box, view: Size): Box` (8px around, cut to the window) and `cardAt(light: Box, card: Size, view: Size): { left: number; top: number; width?: number }`.

- [ ] Failing tests: beside, under or above without overlap when there is room; phone (<640px) at the bottom, at the top when the light is low; always inside the window at 390×844, 844×390 and 1440×900, also when the light fills the window.
- [ ] Implement, pass, commit `feat(walkthrough): place the light and its card`.

### Task 3: The spotlight

**Files:** Create `apps/web/components/walkthrough/provider.tsx`, `spotlight.tsx`. Modify `apps/web/components/providers.tsx`, `app/globals.css`.

**Interfaces — Produces** `useWalkthrough(): { running: string | null; start(id: string, from?: "hub" | "page"): Promise<void>; last: string | null }`.

- [ ] Provider: `start` finds the address (static or `Find`), pushes it, remembers where the learner was; leaving the tour's page ends it.
- [ ] Spotlight: waits for the page (marker visible and no skeleton, at most 8 s), keeps the steps that exist, lights one after another. Card: title, text, "2 of 5", Close (Skip in First steps), Back, Next, Done. Keys: arrows, Escape; every key is caught before the page. Focus stays in the card, title announced; focus returns to the tour's Start button on the Walkthrough screen.
- [ ] Nothing to light: "Nothing to show here yet" with Close.
- [ ] Commit `feat(walkthrough): the spotlight`.

### Task 4: Markers in the pages, the Walkthrough screen and the menu

**Files:** Create `apps/web/app/(learning)/walkthrough/page.tsx`, `view.tsx`. Modify `components/shell.tsx` and the pages (attributes only), `app/(learning)/notifications/list.tsx` (does not mark notices as read while its tour runs).

- [ ] Add `data-tour` markers until the marker test of Task 1 passes.
- [ ] Walkthrough screen: "Show me the page I was on", index of sections with "2 of 5 seen", rows with Start, step count, "Example", "Seen".
- [ ] "Walkthrough" in the You menu and the drawer.
- [ ] Commit `feat(walkthrough): the Walkthrough screen in the You menu`.

### Task 5: First steps

**Files:** Create `apps/web/components/walkthrough/first-steps.tsx`. Modify `app/(learning)/layout.tsx`, sign-in helpers of the browser suites and `ui-audit/*.mts` (set the mark).

**Interfaces — Produces** `isNew({ sessions, cards, plan }): boolean` in `lib/walkthrough/marks.ts`.

- [ ] Failing tests: `isNew` false with one session, one card or a plan.
- [ ] Browser test: opens for an empty account, Skip closes it, a reload does not bring it back.
- [ ] Commit `feat(walkthrough): First steps the first time a learner signs in`.

### Task 6: Example screens and browser tests

**Files:** Create `apps/web/app/(practice)/walkthrough/example/[screen]/page.tsx`, `components/walkthrough/examples/*.tsx`. Test `apps/web/e2e/walkthrough.spec.ts`, `e2e/mobile.spec.ts`.

- [ ] Example data parsed with the contracts' zod schemas in a unit test (`practiceDetail`, `assessmentDetail`, `examDetail`, `interview`).
- [ ] Browser: every tour of the list, desktop and phone, lights each step inside the window; no request other than GET; localStorage unchanged except marks; axe on the hub, a card and an example; keys do not reach the flashcards; Back ends the tour; 844×390 keeps the buttons in the window.
- [ ] Commit `feat(walkthrough): example practice, exam and report screens`.

### Task 7: Check and document

- [ ] `pnpm typecheck`, `pnpm lint`, unit tests, `pnpm build`, full browser suite; look at screenshots in light and dark, desktop and phone; Impeccable detector; code review.
- [ ] `docs/frontend.md` and DESIGN.md: how to add a tour or a step. Commit `docs(walkthrough): …`.
