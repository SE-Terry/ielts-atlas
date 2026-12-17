# IELTS Atlas

Local acquisition and validation of BlackTim Academic Writing Task 2. The two Notion views share a single dataset. Other entries in the registry are references for future work. No learning content or browser profiles are published.

## Run locally

Use Python 3.12 or newer, uv and Google Chrome. Run commands from the repository root.

```sh
uv sync --locked
uv run ielts-kb inspect
uv run ielts-kb acquire --source blacktim --dataset academic-writing-task2
uv run ielts-kb acquire --resume
uv run ielts-kb normalize
uv run ielts-kb export
uv run ielts-kb validate
uv run ielts-kb status
uv run ielts-kb rebuild
uv run ielts-kb run
uv run pytest
```

Inspect reads local acquisition evidence. Acquire always resumes from saved responses. Run combines acquisition and rebuild. Rebuild performs normalization, export and validation offline. Validation exits nonzero for partial or blocked data and still writes reports. Set `SHOW_BROWSER=1` in the shell for a visible window. No cookies or integration secrets are required.

## Acquisition options

Playwright opens the public table in an isolated context, follows Load more and scrolls through virtualized rows. It preserves the page and collection responses served to that browser. No private endpoint is called directly. The flat view is preferred for pagination. The grouped view supplies additional provenance. Notion response structures can change. A partial attempt may replay earlier pages when the site provides no persistent cursor. Completed tables are skipped. One browser tab is active at a time. The downloader spaces pagination, bounds retries with exponential backoff and stops on interruption. Inspect logs/events.jsonl for HTTP errors.

If access is limited, use [Duplicate](https://www.notion.com/help/duplicate-public-pages) only when enabled or ask the owner for a [Markdown & CSV export](https://www.notion.com/help/export-your-content). Include all rows, subpages and files. Place only this Academic database ZIP or CSV in exports/. A public URL alone does not grant [Notion integration access](https://developers.notion.com/reference/query-a-data-source). No API token is used.

```sh
uv run ielts-kb import-notion --input ./exports/
uv run ielts-kb rebuild
```

CSV exports can omit Notion page IDs. The importer retains explicit page identifiers and uses the source numeric Id plus prompt to reconcile browser records when available. Otherwise the raw row determines the fallback ID. Keep the ZIP to preserve original Markdown and media. Linked files in matched Markdown pages are stored by checksum. CSV alone cannot establish browser pagination or missing nested pages.

## Local files

- `config/sources.yaml` and `data/sources.json` preserve URLs, alternative views and historical estimates.
- `data/raw/blacktim/academic-writing-task2/` and `data/raw/notion-exports/` contain immutable source snapshots named by SHA-256. Preserve modification timestamps when copying these files. They supply acquisition times.
- `data/blacktim/writing/academic/task2/questions.jsonl` is canonical. Adjacent CSV uses UTF-8 with BOM and JSON arrays.
- `data/processed/knowledge-base/academic-writing-task2.md` groups prompts under Academic Task 2. SQLite at `data/processed/ielts.sqlite` includes full records as JSON, indexed prompts, raw response provenance and attachment references.
- `reports/` contains acquisition-report.md, acquisition-report.json, validation-report.json, failed-sources.json and dataset-inventory.json. Byte totals exclude logs, reports, unrelated datasets and the Python environment.

A size hint alone cannot verify completeness. Validation checks unique source IDs, pagination, missing page bodies, typed fields, SHA-256, CSV and SQLite equality and database integrity. Exact duplicates use whitespace-normalized text. RapidFuzz ratios of at least 90 flag other pairs for review. Neither filter deletes distinct source rows. Raw properties preserve original rich text, dates and punctuation. Only explicit full dates in supported formats are parsed.

[IELTS Passport Academic Task 1](https://ieltspassport.com/writing/task1?section=academic) is metadata only. Its [terms](https://ieltspassport.com/terms) prohibit automated extraction. Obtain authorization from the provider before importing material.

## Interpreting results

The collection page ID appears in the registry. Each row carries its underlying Notion collection ID and page UUID. Repeated observations across views merge by UUID. Similar wording and exact matches across different UUIDs retain separate rows. The flat view must end with no further pages and its distinct UUID count must match the source count. The grouped view can contain the same row in multiple themes.

The Academic table determines module and task. The report flags rows whose original Task property is zero, and raw_properties retains that value. Yearless dates stay unparsed. The parsed date range describes only rows with full recognizable dates. Nested text may be incomplete in the source. Browser media blocks, if encountered, flag the acquisition as partial and require an authorized file export.
