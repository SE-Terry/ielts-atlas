# Frontend

`apps/web` is a Next.js 16 App Router app (React 19, TypeScript, Tailwind CSS 4, TanStack Query 5, Lucide icons, Recharts). Response shapes come from the shared Zod schemas in `packages/contracts`, the same ones the API uses to validate its output, and the client parses every response with them.

## Routes

| Path | Screen |
|---|---|
| `/login` | Sign in. Only relative `next=` destinations are followed. |
| `/` | Overview: the one next action (resume, due words, or the least recently practised skill), catalogue drawers with live counts and readiness, due words, recent sessions. |
| `/writing`, `/writing/[id]` | Writing bank (module, task, theme, type, readiness, samples; filters in the URL) and question detail with visual, samples, a Google search for more samples (`lib/find-samples.ts`; also after submitting, never while writing) and start practice. |
| `/speaking`, `/speaking/[id]` | Speaking bank, a random full test (one ready prompt per part), prompt detail, per-question practice. |
| `/reading`, `/reading/[id]` | Papers and passages; a paper or passage outline without answers. |
| `/listening`, `/listening/[id]` | Listening exercises and outline. |
| `/practice/[sessionId]` | The focused workspace while in progress; the review once submitted, withdrawn or expired. |
| `/vocabulary`, `/vocabulary/[id]`, `/vocabulary/review`, `/vocabulary/deck`, `/vocabulary/dictionary` | Explorer, entry with dictionary senses and IPA, FSRS review, the learner's deck, sense search. Words of the learner's own have the same page (`own-…`), where they are changed and deleted. |
| `/library`, `/library/resources/[id]`, `/library/scripts/[id]`, `/library/documents/[id]` | Assessment resources, examiner-marked scripts, bilingual phrases (`lang="vi"`), guides. |
| `/saved`, `/history`, `/progress`, `/settings` | Bookmarks, sessions, totals and charts, study plan and display settings. |
| `/walkthrough`, `/walkthrough/example/[screen]` | The tours of every screen, in ten sections; practice, exam and report screens with invented content for them. |

`proxy.ts` sends requests without a session cookie to `/login`; the `(learning)` and `(practice)` layouts confirm the session with the API on the server and handle expiry. Every client call goes to the same origin (`/api/v1/...`). On a 401 the client returns to sign-in with the current page as `next`.

## Practice lifecycle

1. A detail page calls `POST /practice`. If an in-progress session already has the same selection, the button resumes it instead.
2. The workspace saves drafts with `PUT /practice/:id/draft`, one and a half seconds after typing stops, and keeps a copy in `localStorage` on every change. On load, a local copy newer than the server's is restored and saved, with a notice. Saving is retried after errors and when the browser comes back online, and leaving with unsaved changes asks for confirmation. The status line says Saving, Saved, Not saved or Offline in words.
3. Submit asks for confirmation, then `POST /practice/:id/submit`. Reading and Listening come back scored by the server against the published keys (raw score only, never a band); Writing and Speaking are saved and marked "Not assessed".
4. The same URL then shows the review: every answer position with the accepted answer and explanation, and the transcript for Listening; or the learner's text beside the task, linked samples and the band descriptors.

Every workspace uses the **exam frame** (`components/exam`), which copies the computer-delivered IELTS test: a header with time left (hide, help, text size and contrast settings, volume, notes), grey part banners, the passage and questions side by side with a draggable divider, a bottom question navigator (answered numbers underlined, a Review flag that turns a number into a circle, previous and next), right-click or select-to-highlight and notes, and "Word count" under the essay.

**Source pages** (`components/source-pages.tsx`): the printed pages of a Reading or Listening test are one sheet to scroll, as in a PDF viewer, with the page number, sizes from 50% to 300% and a full screen. It fills the pane of the test screen; on the results page it is a window of its own height. The server draws a page each time it is asked for, so only the pages near the one in sight are asked for, and none of those that rush by. The Library shows its documents and sample scripts in the same sheet (`components/pages-viewer.tsx`). On a phone held sideways a button opens them over the whole screen.

Two modes, chosen on the detail page:

- **Practice mode** (default): the timer counts down and then shows time over; nothing locks. Listening allows pausing, replay and seeking.
- **Test conditions** ("Start under test conditions"): the session starts with `seconds` (Writing Task 1 20 min, Task 2 40, a Reading passage 20, a full paper 60, Listening 40). The answers are handed in about four seconds before the server's expiry; Listening audio plays once with no pause or seek. The server already rejects late drafts and submissions, so no backend change was needed.

Highlights, notes, flags and play-once progress are stored per session in `localStorage` (`atlas-marks:`, `atlas-flags:`, `atlas-heard:`); exam display settings in `atlas-exam-settings`.

Answer controls: label choices (TRUE/FALSE/NOT GIVEN, YES/NO/NOT GIVEN) appear only when the source instructions name them; every other type is a typed answer, because option lists and question boundaries are not invented. The source text and the approved page images stay one click away.

## Walkthrough

**You → Walkthrough** lists about fifty short tours. A tour opens the real page, dims it and lights one element after the other, with a card that says what it is for. **First steps** opens by itself once, on the Overview of a learner without practice, words or a plan, and can be skipped at every step; every other tour starts only from the Walkthrough screen. Which tours were seen is kept per account on the device (`atlas-walkthrough:`). Nothing is sent to the server.

- `lib/walkthrough/tours.ts` holds all texts and steps. A step names an element by its `data-tour="…"` mark; `or` gives another element (and words) for other sizes or an empty page, `press` a tab that must be opened first. A step whose element is not on the page is left out, and the count follows.
- A page with an id in its address needs `find`: it asks the API for a page this learner can open, and says so when there is none.
- Screens that would start or write something have an example instead (`components/walkthrough/examples`): the app's own components with invented content, `inert`, with their own query cache, and always marked "Example".
- **A new page needs a tour, and a changed page a look at its tour.** `test/walkthrough.test.ts` fails when a learner page has none, when a mark is gone, or when a text is too long. `e2e/walkthrough.spec.ts` takes the tours on desktop, phone, small phone, sideways and tablet: something is lit, the card is whole and does not hide it, nothing is sent. By default it takes every tour on desktop and phone; `ATLAS_TOURS=all` takes every tour at every size, `ATLAS_TOUR_SHOTS=<folder>` keeps a picture of each step, and `--workers=4` makes it quick.
- A bar that stays at the bottom of a screen has `data-tour-floor`, so that the light ends above it.

## Assets

Images, audio and PDFs load only through `/api/v1/assets/:id/content`, which checks the session and the asset's delivery rule. Approved PDF pages render as PNG (`?page=N`); PDFs that learners may open whole are drawn the same way for the Library's viewer, and keep a link to the file; audio streams with byte ranges. Blocked assets return 404, and the UI says a visual is unavailable instead of guessing. Nothing educational is placed in `public/`.

## Data and state

TanStack Query caches server data (30-second default freshness; catalogue lists longer). Mutations invalidate history, progress and cards. List filters live in the URL. The theme (`atlas-theme`: system, light or dark) and reading text size are stored per device and applied before paint, to avoid a flash.

## Design

Passport system since Phase 4.2: see [DESIGN.md](../DESIGN.md) and [phase4.2-design-system.md](phase4.2-design-system.md). Tokens are in `app/globals.css`. Fonts (Manrope with a Vietnamese subset, Literata) are self-hosted in `app/fonts`. Illustrations and their provenance are in `design/illustrations/`. Presentational textbook, reader, course and Workbook components are in `components/resources/`, previewed with fixtures at `/design-preview` only when `ATLAS_DESIGN_PREVIEW=1` (see [phase4.2-design-integration-contract.md](phase4.2-design-integration-contract.md)).

Local design preview against the synthetic test learner: run `scripts/e2e-db.sh` with `ATLAS_E2E_DB=atlas_e2e_redesign`, then `scripts/preview-stack.sh` (web 3720, API 3820, scripted AI only).

## Speaking AI (Phase 5.2)

- `components/ai/recorder.tsx`: `MediaRecorder` with runtime capability check, codec negotiation
  (WebM/Opus, then MP4, Ogg), stop on page hide, `beforeunload` warning for unsaved takes, and an
  "experimental" notice on phones and tablets (user agent / touch points) until physical-device
  tests pass.
- `components/ai/request.tsx` `SpeakingAssessmentRequest`: recording-specific Google consent
  (`AudioDisclosure`, `PUT /me/ai/audio`) or "Keep this recording local"; Settings has the same
  control. The Writing consent card is unchanged.
- `components/ai/progress.tsx`: Speaking shows "Transcribing speech", each provider separately,
  and the Speaking waiting message (adapted for local-only).
- `components/ai/report.tsx` `SpeakingBody`: calibration notice, recording player, timestamped
  transcript lines and suggestions that play the recording from that time (segment resolution),
  suggestion source, pronunciation basis, recording length instead of a word count.
