# Cambridge practice and full tests

## Proposed phase after 5.2

Start with one verified Academic book and one complete test. Expand to other editions after the first test works from selection through review. Treat every advertised download as a candidate. A folder listing, a filename and a successful transfer each give different evidence.

### 1. Establish the inventory

Keep source archives in a private staging directory outside the repository and the API asset root. Record the source page, retrieval date, file hashes, title page, module, edition, test labels, matching audio and answer pages. Review permission for each intended audience before publication. Keep restricted materials out of external AI requests. Cambridge separates [free sample papers and preparation books](https://www.cambridgeenglish.org/exams-and-tests/ielts/preparation/). Track these separately.

Inventory volumes 1–10 from their actual contents. From [volume 11](https://assets.cambridge.org/97813165/03850/copyright/9781316503850_copyright_info.pdf), distinguish Academic and General Training editions. Preserve printed test numbers. Record gaps at skill level. Match by content hash and page or track ranges to detect repeated material across modules. Never infer four available tests from a book number.

### 2. Build the book shelf

Add Cambridge under Practice in the authenticated learning shell. Allow filters by module, volume, skill, completeness and personal progress. Open a volume to see its tests and a row for each skill. A learner can practise a single available skill, resume a draft or start a complete mock. Show why a missing section is unavailable. Keep coursebooks, language workbooks and sample materials in the Library with links to relevant practice.

Extend the versioned import with books, editions, tests and ordered references to existing papers, sections and prompts. Keep the mapping in local data. Use a stable edition identifier and explicit source locators. Validate against an isolated PostgreSQL database before a production import. Preserve attempts against their original catalog version.

### 3. Validate a playable test

- Listening needs four ordered parts, verified audio boundaries, positions 1–40 and a checked key. Compare track starts and ends against transcripts.
- Reading needs three sections, positions 1–40, source passages, instructions and a checked key. Verify word limits, grouped responses and accepted alternatives.
- Writing needs both tasks with an Academic visual or a General Training letter prompt. Save both drafts against one shared clock.
- Speaking needs all three parts with preparation time for the cue card. Reuse recording consent and private storage. Offer a separate speaking sitting.

Require all four validated skills for the complete mock action. Keep answer pages, worked examples, transcripts and explanations inaccessible from the active test payload and asset endpoints. Test the raw HTTP responses as well as the interface.

### 4. Run and review

Use the existing authenticated practice sessions as children of a learner-owned attempt. Store the mode, catalog version, current section, server deadlines and submission state. Keep current untimed practice behaviour. In exam mode, enforce transitions and audio rules on the server, recover drafts following reconnection and make repeated submissions idempotent.

Reuse deterministic scoring for Reading and Listening. Show raw correct counts and per-question feedback after submission. Keep Writing and Speaking assessments optional and clearly labelled as estimates. Show progress by edition and skill with separate first attempts and retakes. Link mistakes to targeted practice and saved vocabulary.

### Release checks

Test missing audio, mixed editions, duplicate question numbers, broken source pages, incomplete keys, timer expiry, refresh, concurrent tabs, keyboard navigation, narrow screens, another learner’s session and a catalog update during a mock. Verify no answer leakage, no restricted cloud processing and no regressions in standalone practice. Publish a coverage report with available skills, complete tests and exclusions by edition.
