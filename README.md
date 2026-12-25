# IELTS Atlas

A local archive of seven public BlackTim Notion databases for IELTS practice. The source registry includes two views of Academic Writing Task 2, both mapped to one dataset. The public repository contains the pipeline and source URLs. All data, exports, logs and reports stay local.

## Web app

IELTS Atlas has a private web app for study: question banks, Writing, Speaking, Reading and Listening practice with real answer-key scoring, a vocabulary explorer with spaced-repetition review, a library, history and progress. It runs on this machine for one family: accounts are made by the owner, registration is closed, and the owner's portal is reachable only inside the owner's Tailscale network.

- [AI features and who has them](docs/ai-capabilities.md)
- [Development](docs/development.md): commands, test account, end-to-end tests
- [Frontend](docs/frontend.md): routes, data flow, practice lifecycle
- [Architecture](docs/architecture.md): how the browser, web server, API and database connect
- [Tailnet access](docs/tailnet-access.md): private HTTPS through Tailscale Serve, services, troubleshooting
- [Design system](DESIGN.md)

## Local application API

The [backend guide](docs/backend.md) covers the TypeScript workspace, development PostgreSQL, account provisioning, HTTP examples, API contracts, migrations and verification. Run the Python pipeline separately to create the educational exports. A public clone contains no educational data. The backend reads local exports only during an operator import.

## Python setup

Run from the repository root with Python 3.12 or newer and uv. Browser acquisition requires Google Chrome. An existing archive can be rebuilt offline without Chrome.

```sh
uv sync --locked
uv run ielts-kb inspect
uv run ielts-kb status
uv run ielts-kb run
```

Run resumes acquisition, normalizes the raw files, exports local formats and validates them. Completed tables with no missing bodies skip browser startup. Inspect reads local capture evidence. Status reads the last acquisition report. Use the following commands to run stages independently.

```sh
uv run ielts-kb acquire --source blacktim --resume
SHOW_BROWSER=1 uv run ielts-kb acquire --dataset general-training
uv run ielts-kb normalize
uv run ielts-kb export
uv run ielts-kb validate
uv run ielts-kb rebuild
uv run pytest
uv run ruff check
```

Rebuild is the offline equivalent of run. Validation exits nonzero when a BlackTim dataset is partial or blocked. The acquisition commands always resume. Use the registry keys below with `--dataset`.

| Key | Normalized directory under data/blacktim | Contents |
|---|---|---|
| academic-writing-task2 | writing/academic/task2 | Academic essays |
| general-training | writing/general-training | Combined questions and task1, task2 subsets |
| speaking | speaking | Combined questions and part1, part2, part3 subsets |
| b1, b2, c1, c2 | vocabulary/{level} | Vocabulary entries and phrases |

## Acquisition

If authorized exports are available, place each table's ZIP or CSV in its own folder under exports/. For example, use `exports/b1/` for B1. For a single table, files can go directly in exports/. Specify the matching dataset. The default import target is Academic Writing Task 2.

```sh
uv run ielts-kb import-notion --dataset b1 --input ./exports/
uv run ielts-kb rebuild
```

Use [Duplicate](https://www.notion.com/help/duplicate-public-pages) where enabled or request a [Markdown & CSV export](https://www.notion.com/help/export-your-content) from the owner. Include all rows, files and subpages. Public page access alone does not grant [Notion integration access](https://developers.notion.com/reference/query-a-data-source). No API token is used.

The importer keeps the original archive. It reads nested ZIPs, CSV properties and Markdown pages matched by page ID or title. It saves linked local attachments by checksum. A CSV may omit UUIDs. Explicit UUIDs take precedence, then a matching numeric source Id and title where available. Otherwise the row content determines a fallback ID. Ambiguous identical rows without IDs may collapse. An export alone cannot prove browser pagination. Check the validation report before relying on completeness.

Playwright opens public views in an isolated browser context and saves responses served during normal page rendering. It follows Load more controls and scrolls through virtualized rows. No private endpoint is called directly. An interrupted table can replay earlier pages if the site has no persistent cursor. Captures are content-addressed. One tab runs at a time. Each source is attempted once per acquisition command. HTTP 429 stops that attempt and the downloader observes Retry-After or a two-minute cooldown before the next source. Inspect logs/events.jsonl before explicitly resuming. Set SHOW_BROWSER=1 in the shell to see Chrome. Do not supply credentials.

## Local files and verification

- `config/sources.yaml` and `data/sources.json` record URLs and historical estimates. The original page ID appears in each URL. The underlying collection and page UUIDs are preserved in normalized records.
- `data/raw/blacktim/{dataset}/` and `data/raw/notion-exports/` contain source snapshots named by SHA-256. Preserve modification times when moving raw files. They supply the acquisition timestamps.
- JSONL is canonical. Adjacent CSV files use UTF-8 with BOM and JSON for arrays and objects. Markdown is under `data/processed/knowledge-base/`. Combined tables and their subsets contain the same records. Count the combined tables only.
- `data/processed/ielts.sqlite` contains sources, identities, indexed writing questions, speaking questions, vocabulary entries, attachments, acquisition runs and record provenance. Each content table retains the full record in record_json.
- `reports/` contains acquisition-report.md, acquisition-report.json, validation-report.json, failed-sources.json and dataset-inventory.json. Totals include current raw files, normalized files, snapshots, the shared registry and SQLite once. They exclude backups, logs, reports and the virtual environment.

Validation requires the source count and evidence of exhausted pagination. Flat views require a terminal page and matching distinct IDs. Grouped views use the per-group counts and union of member IDs. Checks cover raw checksums, typed fields, missing bodies, CSV and SQLite equality, Markdown source links and record provenance. Media blocks that require a separate download trigger partial status. Request a file export if needed.

Different UUIDs with the same question remain separate. Exact question matches normalize whitespace. Vocabulary comparisons include headword, base word, guideword, part of speech and topics. RapidFuzz ratios of at least 90 flag similar distinct prompts or headwords for review. Near matches are retained. The validation report records exact question overlap across sources.

The Academic table supplies its task classification. Three original Task values of zero are retained and flagged. Only recognizable full dates are parsed. Missing dates, definitions, examples and other optional fields stay empty. Vocabulary uses the source Base Word title, including multiword phrases. Raw properties and the snapshot schema preserve original values.

[IELTS Passport](https://ieltspassport.com/terms) prohibits automated extraction. Its links and previously recorded metadata remain separate from the BlackTim acquisition. No Passport content is fetched.

## Reading Speaking and General Training

Speaking has several prompts per source row. The question field preserves the full normalized Text, with the original rich text in raw_properties. Theme maps to topic and Year remains a list of source labels. For Parts 1 and 3 the questions list keeps question lines, splits adjacent numbered prompts and excludes headings. The parser also accepts observed unpunctuated lines beginning with What, Do or Should. Part 2 keeps the whole card including its instructions. Part 3 discussion prompts populate follow_up_questions. No explicit relation property links Part 3 to particular Part 2 cards, so no pairings are inferred. Derived prompt counts are separate from the number of source rows.

General Training uses the original Task multi-select to separate letters and essays. Some grouped views load additional rows through browser sync responses. The pipeline excludes Notion templates, verifies distinct row IDs against both group totals and the overall count, and retains all prompt instructions.

## Phase 2 local archive

Start with the seven Phase 1 datasets in place. `uv run ielts-kb run --phase 2` checks the expansion registry, downloads missing permitted files, normalizes, enriches, exports and validates. It does not open Notion. Phase 1 commands continue to work. Once expansion manifests exist, an offline rebuild also refreshes the combined catalog.

Install Poppler (`pdftotext`, `pdftoppm`), FFmpeg (`ffprobe`) and Tesseract with English data for local document processing. The current workstation has an additional Tesseract installation inside .venv/ocr. Back up the archive and local review manifest before replacing the environment. OCR is local and may have errors. The original file and page take precedence.

```sh
uv sync --locked
uv run ielts-kb sources inspect
uv run ielts-kb acquire --source legacy-msg
uv run ielts-kb acquire --source ielts
uv run ielts-kb run --phase 2
uv run ielts-kb enrich vocabulary
uv run ielts-kb coverage
uv run ielts-kb validate
uv run ielts-kb rebuild
uv run pytest -q
uv run ruff check
```

The expansion and research sections in config/sources.yaml distinguish downloadable inputs from metadata-only references. The configured download command uses one HTTP request at a time, validates existing SHA-256 files and checkpoints each source. HTTP 429 stops that source. Errors are retained across runs. Review the recorded permission and retry time before updating a failed URL or clearing a failed entry from its local manifest. Browser acquisition and authorized ZIP imports remain available through Phase 1.

### Storage and privacy

- Source files remain untouched. data/raw/resources/{source}/manifest.json maps each original location to a content-addressed file, size, MIME type, timestamp and SHA-256. Audio records include duration in seconds.
- Local files default to private. The untracked data/raw/resources/legacy-msg/review.json contains the reviewed SHA-256 keys. Set approved to true only for reviewed educational content. For a Task 1 image record visual_type, has_prompt, full_instructions and, if visible, reported_label. Preserve this file with the local backup. Unreviewed or changed files remain outside the general educational tables. The original local files, private text, binary copies and review decisions must never be committed.
- data/private/ includes private study material and separately quarantined files with restrictive notices. The latter are excluded from the general index. Do not reuse restricted documents without permission.
- data/processed/atlas/ holds JSONL and selected CSV tables. data/enrichment/vocabulary/ contains separate matches, lexemes and senses. data/processed/knowledge-base/ holds per-source Markdown. Binary inputs are in data/attachments/. Raw OCR and text caches are under data/raw/text/.
- data/processed/ielts.sqlite retains the Phase 1 tables. The local Phase 1 reference copy in data/phase1/ allows row-by-row comparison. Reports and artifacts use the current workstation's measured coverage. The data directory size includes the reference copy, private materials and caches.
- reports/initial-coverage.json records the pre-expansion snapshot. Read coverage-report.md, phase2-acquisition-report.md, source-inventory.json, source-eligibility.json, phase2-validation-report.json, vocabulary-enrichment-report.json, deduplication-report.json and asset-integrity-report.json for current evidence.

### Using the data

Prompts link to canonical_questions. Exact whitespace-normalized questions share a canonical ID. Visual identity also includes the figure and page. Similar prompts stay separate. Scripts link to the observed prompt only when supported. Retain multiple publisher copies as evidence. Official examiner scores apply to the cited sample alone. A scanned script has a page span and examiner feedback but no invented transcription or word count. PDF creation dates are technical metadata. They do not establish exam dates.

Reading papers link to sections, question groups and numbered items. Use the whole section for the passage, options, instructions and figures. A group's instructions_and_items preserves the item context. Numbered answers are indexed separately. Multi-answer sets may allow any order. Keep the original key for grading rules. A complete Reading paper must have all 40 answer positions. Listening exercises require recording, transcript, questions and key. These samples do not constitute a continuous Listening mock or a complete four-skill test.

The readiness flag is a conservative structural screen. BlackTim essays require an explicit question ending or recognized discussion instruction. Letter tasks need a letter instruction and multiple lines. Speaking cards need multiple lines of instructions. Academic Task 1 needs a reviewed visual with a usable prompt. Local pictures missing instructions remain available for review. Source row counts include repeated copies. Readiness counts distinct prompt IDs. For Reading and Listening the counting unit is an answer position.

Vocabulary candidates come from [Open English Wordnet 2026](https://en-word.net/downloads), derived from Princeton WordNet and distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). IELTS Atlas filters the XML and links its senses to local entries. A single compatible spelling, part of speech and sense without a disambiguating guideword can match automatically. A unique guideword hit remains probable. Unresolved candidates never populate matches.sense_id. Examples, forms and pronunciation varieties are retained only where supplied.

Simple meanings in the word look-up come from [Simple English Wiktionary](https://simple.wiktionary.org/), distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as extracted by [kaikki.org](https://kaikki.org/) and shortened by Atlas. Words it does not have are explained by the full Open English Wordnet, also shortened. The Vietnamese is an automatic translation by Google.

```sql
SELECT p.area, count(DISTINCT p.canonical_id)
FROM prompts p WHERE p.ready GROUP BY p.area;

SELECT t.id, s.page, g.kind, i.number, i.answer, a.path
FROM tests t JOIN sections s ON s.test_id=t.id
JOIN groups g ON g.section_id=s.id JOIN items i ON i.group_id=g.id
JOIN assets a ON a.id=s.asset ORDER BY t.id,i.number;

SELECT json_extract(v.record_json,'$.word'), json_extract(s.record_json,'$.definitions')
FROM vocabulary_entries v JOIN matches m ON v.id=m.id
JOIN senses s ON s.id=m.sense_id WHERE m.status='exact_match';
```

### Permissions

Use official sample downloads for personal study and retain all document notices. Review [IELTS Partners' copyright terms](https://ielts.org/legal/ielts-copyright-and-trade-mark-statement) and [IDP legal notices](https://ielts.idp.com/vietnam/legal-notices/en-gb) before further use. The IDP Focus workbooks require written permission for reproduction. The official sample downloads are separate files. [Writing Guide with Handbook](https://openstax.org/books/writing-guide/pages/handbook) is credited to OpenStax, Rice University, under CC BY-NC-SA 4.0 with exceptions identified in the book. No acquired educational content is licensed by this repository. Do not redistribute the archive or expose private materials through a shared service.
