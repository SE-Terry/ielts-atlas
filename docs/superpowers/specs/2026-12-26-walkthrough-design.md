# Walkthrough: spotlight tours of every learner screen

Approved by the owner on 2026-12-26.

## Intent

Learners should understand what IELTS Atlas does and what each screen is for. They open the walkthrough
themselves, from the "You" menu, and choose the part they want explained.

## Goals

- "Walkthrough" in the "You" menu (top bar and phone drawer) opens a page with one section per feature.
- Every learner screen has its own short tour of 3 to 6 spotlights: about 45 tours in 10 sections.
- "Show me the page I was on" starts the tour of the screen the learner came from.
- A new learner is shown the basics first: a short "First steps" tour opens by itself the first time they
  sign in, and can be skipped at any step.
- The UI follows DESIGN.md (the Study Passport); the exam frame keeps its own look.

## Non-goals

- Only "First steps" starts by itself, and only once. Every other tour stays on the Walkthrough screen and
  starts when the learner chooses it. Nothing on other pages invites the learner to one.
- No Vietnamese text now. It is possible later, checked by a person.
- No database, contract or API change.
- Putting it live is a separate step.

## Anti-goals

- A tour that starts a session, spends AI capacity, saves a preference or leaves an entry in History.
- Example content that could be taken for the learner's own result, or for real exam material.
- A lit element that is not what the text describes.

## Approaches

1. **Spotlights on the real screens, with labelled examples for practice, exams and reports. Chosen.**
   Always matches the app; the examples need invented content and a guarantee that they save nothing.
2. Screenshots with captions. Simple, but out of date with each design change, and not a spotlight.
3. Real screens only. Least work, but leaves out the screens learners most need explained.

## Design

**Sections:** Start here; Four skills; Practice screens (examples); Mock exams; Vocabulary; Textbooks and
courses; Library and saved; Study plan; AI feedback and tutor; Your record and settings.

**Spotlight:** the page is dimmed except for one element. A card holds a title, one or two plain sentences,
"2 of 5", Back, Next and Close. On phones the card sits at the bottom. The page behind cannot be used during
a tour. Keyboard: focus stays in the card, arrow keys move, Escape closes, focus returns afterwards. Reduced
motion is respected. Meaning is never carried by motion or colour alone.

**Pages without data:** the tour lights the empty panel and says what will appear there later.

**Detail pages** (a question, a passage, a word): the tour opens a real one from the catalogue.

**Examples:** the app's own practice, exam and report components with invented content, marked as an example
for as long as they are on screen. They make no write to the server or to saved drafts.

**First steps:** opens on Overview when this account has no mark on this device and is still empty (no practice,
no vocabulary cards, no study plan). "Skip" is on every step. Skipping, Escape, finishing or leaving the page
marks it as done. It can be shown again from the Walkthrough screen.

**Seen marks:** kept on the device, like the theme, under a short code made from the account's address, so two
learners on one computer each have their own. Consequence: a learner who skips on one device and signs in on
another before doing any practice sees "First steps" once more there.

**Features that are off** (the tutor, recording): their tours are not offered, or say so.

## Left to the builder

File layout, how targets are marked in the pages, exact wording, order of steps, tests.
