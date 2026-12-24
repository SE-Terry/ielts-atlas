# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A small group of independent IELTS candidates: the operator and a few family members or friends, each approved by the operator. They study alone, without a teacher, and most are aiming for high bands. Long sessions (essays, reading papers, listening) happen on a laptop or desktop; short sessions (vocabulary review, a speaking cue card, checking what is due) happen on a phone. Learners reach the app at one public address and sign in; the operator's portal is on the operator's Tailscale tailnet only.

## Product Purpose

IELTS Atlas is a self-hosted study workspace built on a locally curated knowledge base of IELTS material: Writing and Speaking question banks, complete Reading papers, Listening exercises with audio, a CEFR vocabulary list linked to an independent dictionary, examiner-marked scripts and official assessment criteria. It answers, for each learner: what to study next, what is available, how to start, what is saved, what is done and what vocabulary is due. Success is a learner who opens the app, resumes or starts deliberate practice within seconds and trusts every number and every piece of content they see.

## Positioning

The catalog is real, versioned and honest about its own gaps. Every count comes from the live import. Incomplete material (for example Academic Task 1 prompts whose visual is missing) is labelled as such and never offered as normal practice. Objective scores come from a deterministic scorer against published keys. Writing and Speaking practice is stored, not scored; every learner can ask for an AI assessment, which gives clearly labelled estimated bands with evidence, limitations and the calibration findings, never presented as an official IELTS score. No synthetic progress.

## Operating Context

- Authentication: Better Auth email and password, Anyone can ask for an account with a display name, an email and a password; it works only after the operator approves it in the portal. The operator can also create accounts there or from the shell.
- A learner works through: Overview, a question bank (Writing, Speaking), a paper or exercise (Reading, Listening), Vocabulary and its FSRS review queue, a Library of assessment criteria, examiner scripts, phrases and supplementary documents, Bookmarks, History and Progress.
- Practice sessions are server-side with draft saving; one Writing prompt, one Reading paper or passage, one Listening exercise, or up to 20 Speaking prompts per session.
- Timers are informational. Learners may keep writing after time runs out, seek in audio, and replay. Reference material (samples, transcripts) is never shown automatically during practice.
- Assets are delivered only through the authenticated API: approved PDF pages are rendered as images, approved files and audio stream with byte ranges, blocked files are never reachable.

## Capabilities and Constraints

- Real backend: NestJS on loopback, PostgreSQL, Zod contracts in `packages/contracts`. The frontend consumes those contracts and adds no second auth or scheduling system.
- Every active learner has the same features, the AI ones included (`docs/ai-capabilities.md`); only the owner administers. Speaking can be recorded, transcribed and assessed, and practised with an examiner made of prepared questions and the browser's voice.
- Reading and Listening question groups keep their source layout as text; the API supplies numbered answer positions and source page numbers but not structured options. Interactive controls are only offered where the structure is unambiguous (True/False/Not Given, Yes/No/Not Given); every other position is a typed answer next to the source text and page image.
- Vocabulary entries may have a confirmed dictionary sense, probable or multiple candidates, or none. Only confirmed senses are presented as definitions.
- The app is private: only accounts the operator made or approved can sign in. The learner site has a public address; the portal is tailnet only, never Funnel. The repository is public, so no data, screenshots with learner data, or secrets are committed.

## Brand Commitments

- Name: IELTS Atlas.
- Personality: academic credibility, calm concentration, clear organisation, progress through deliberate practice, personal ownership of learning.
- The operator's brief proposes deep forest green and teal as the identity colours, sage, ivory and ink as neutrals, and an ochre accent; semantic colours are reserved for correctness, warnings and errors.
- Not childish, not gamified, no generic AI branding, no imitation of an existing IELTS product.

## Evidence on Hand

- Live catalog via `/api/v1/catalog/overview` and `/catalog/coverage` (counts must never be hard-coded).
- Real Task 1 visuals (PNG and JPEG), Reading and Listening source PDFs rendered page by page, 11 Listening audio files, examiner-marked scripts with criteria scores, 7 official assessment resources, 245 bilingual phrases.
- There is no learner history until learners practise; nothing may be fabricated to fill it.

## Product Principles

1. Content first: the question, passage or word is always the largest thing on the screen.
2. Truth over polish: show what exists, label what is incomplete, never invent scores, bands or content; label every AI estimate as an estimate.
3. One next action: every screen makes the most useful next step obvious, especially resuming unfinished work.
4. Calm under time: practice surfaces stay quiet; time and save state are visible but never alarming.
5. Same app everywhere: desktop for long work, phone for short work, one origin.

## Accessibility & Inclusion

Target WCAG 2.2 AA. Long reading at high zoom, keyboard-complete practice (including flashcards and audio), correctness and timer state never conveyed by colour alone, reduced motion respected. Learners include non-native English readers, so interface copy stays plain.
