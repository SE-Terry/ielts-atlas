# Phase 7 — Textbook and programme recommendations

`apps/api/src/learning/programmes.ts → recommendProgramme()` suggests **one starting resource** and
lists alternatives. It is a suggestion, never a requirement: every book, course and practice set
stays open from Textbooks and Courses.

## Anchor (where the learner is believed to be)

In order of strength, and always stated to the learner:
1. **Official** overall band the learner entered.
2. **AI estimate**: the median of recent Writing AI task-band estimates ("practice estimates, not an official result").
3. **Self-reported** level, mapped only for matching: starting 3.5, building 4.5, confident 5.5, advanced 6.5.
4. **Unknown**: start from the gentlest material and suggest the optional diagnostic.

## Matching

Each book's **publisher-stated** range is parsed from the catalogue ("Bands 5–6.5", "Band 5.5"); each
Atlas course has its own written-for range. The score prefers a range whose bottom sits just below
the anchor, penalises ranges well above it, and slightly penalises books whose top is far below the
target. Series preference (Mindset, Complete, Atlas) and style (textbook-led) are respected.

## Availability

A book whose pages are not readable in Atlas is **never the primary suggestion**. It is listed as an
alternative marked "Not available here yet", and a companion Atlas course covering similar ground
is suggested instead ("… is not available to read here yet; its companion programme covers similar
ground"). 

Since Phase 6F the Mindset and Complete student books are published in the authenticated library, so
they can lead. The plan uses only facts in the catalogue:

* **Unit starts** come from the reviewed `sections` map (page → "Unit N"), limited to pages that exist.
* **Week's first session** of an unopened book opens at the first unit start. Starting it saves that
  reading position only if the learner has none. Later sessions continue from the saved page.
* **Audio** is described from the count of published audio. Complete IELTS Bands 6.5–7.5 audio is
  withheld, and the plan says none is available here.
* Exercises printed inside pages are not marked or checked, and the plan says so. No objectives,
  exercises or answers are inferred.

## Wording rules

* Ranges are labelled as the **publisher's stated level** (books) or **stated level** (Atlas
  courses): "A stated band range describes who the book is written for; finishing it does not
  guarantee that band."
* The basis is always shown (official / AI estimate / your own description / not enough information).
* "Start here instead" lets the learner pick any alternative; "Let Atlas suggest again" clears it.

## Content handling

Only catalogue metadata (title, series, stated range, availability, lesson list) is used. No book
text is sent anywhere, and no vocabulary cards are created from textbooks: adding words remains the
learner's own action.
