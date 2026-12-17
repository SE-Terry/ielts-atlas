# IELTS Atlas

A local archive of seven public BlackTim Notion databases for IELTS practice. The source registry includes two views of Academic Writing Task 2, both mapped to one dataset. The public repository contains the pipeline and source URLs. All data, exports, logs and reports stay local.

## Local setup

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
