---
version: 1
slug: "app"
primary_target: "app"
related_targets: []
---

# Surface brief: IELTS Atlas learning app (all authenticated screens)

Scope: the authenticated Next.js app in apps/web: Overview, question banks, practice workspaces, vocabulary, library, saved, history, progress, settings, plus sign-in.
Mode: Operate (Read inside passages, prompts and library documents).
Audience: independent IELTS candidates (operator plus a few family and friends), long sessions on desktop, short sessions on phones, over a private tailnet.
Job: know what to study next within seconds, start or resume deliberate practice, trust every count and score.
Proof: live catalogue counts from /catalog/overview and /catalog/coverage; real visuals, PDF pages and audio through the authenticated asset API.
Constraints: no fabricated progress, bands or content; incomplete material labelled and never offered as practice; Writing and Speaking unassessed; Speaking text-only; timers informational.
Open decisions: none.

## Direction contract

THESIS: The study app as a library card catalogue: every question, paper and word is a filed card with a drawer code, and the catalogue shows exactly what is ready. It refuses the KPI-card SaaS dashboard and the cream-paper serif reading-room default.

OWN-WORLD: Forest-green shell (#143C37) and a forest desk band, ivory stock ground (#F6F3EB) with brighter card surfaces, ink text, teal (#267A73) only for actions and progress, ochre brass label holders (#B58C48 edge, #C39B59 fill) for drawer codes and due counts. Atkinson Hyperlegible Next for interface and figures (tabular), Literata for titles and long reading. Hairline-ruled rows, fixed column positions, 4px module, 6px radii.

STORY: The learner sees their desk (resume, due words, next suggestion), sees the catalogue drawers with how much is ready, opens a drawer into a dense filed list, starts practice in a focused workspace, and reviews honest results afterwards.

FIRST VIEWPORT: Desktop: 232px forest sidebar; a forest desk band spanning the content with greeting, exam facts line and the resume card; below, a two-column grid with catalogue drawers (readiness bars) on the left and due words plus recent activity on the right. Mobile: forest top bar, desk band stacked, bottom tabs. Primary action: Resume (or Review / Choose a task when nothing is open).

FORM: Card catalogue, grounded candidate 3 of re-roll round 1, seed:113f0df12532695d. Steered by the user: "Make it more modern, less blank". Raises: one saturated ink for the next action (orienteering), every count opens its list (monochrome marketing), columns never move (split-flap), one visible module (Crouwel).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
