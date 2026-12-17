import csv
import json
import sqlite3
from collections import defaultdict
from pathlib import Path

from rapidfuzz import fuzz, process

from ielts_kb.normalization import digest
from ielts_kb.schemas import Writing
from ielts_kb.storage import CSV, DB, JL, MD, META, K, cfg, dump, flat, records

REPORT = Path("reports")


def validate():
    rows = records()
    meta = json.loads(META.read_text())
    stats = meta["stats"]
    failures = []
    groups = defaultdict(list)
    for r in rows:
        try:
            Writing.model_validate(r)
        except ValueError as e:
            failures.append(str(e)[:300])
        groups[" ".join(r["question"].split())].append(r["id"])
    exact = [v for v in groups.values() if len(v) > 1]
    near = []
    keys = list(groups)
    for i, q in enumerate(keys):
        for other, score, _ in process.extract_iter(
            q, keys[i + 1 :], scorer=fuzz.ratio, score_cutoff=90
        ):
            near.append([groups[q], groups[other], round(score, 2)])
    ids = [r["source_record_id"] for r in rows if r["source_record_id"]]
    if len(ids) != len(set(ids)):
        failures.append("duplicate source IDs")
    try:
        with CSV.open(encoding="utf-8-sig", newline="") as f:
            if list(csv.DictReader(f)) != [
                {k: str(v) if v is not None else "" for k, v in flat(r).items()}
                for r in rows
            ]:
                failures.append("CSV mismatch")
        with sqlite3.connect(f"file:{DB}?mode=ro", uri=True) as db:
            if (
                db.execute("pragma integrity_check").fetchone() != ("ok",)
                or db.execute("pragma foreign_key_check").fetchall()
            ):
                failures.append("SQLite integrity")
            if [
                json.loads(x)
                for (x,) in db.execute(
                    "select record_json from writing_questions order by rowid"
                )
            ] != rows:
                failures.append("SQLite mismatch")
    except (OSError, sqlite3.Error) as e:
        failures.append(str(e))
    assets = {Path(a) for r in rows for a in r["attachments"]}
    raw = Path("data/raw/blacktim", K)
    files = (
        set(raw.glob("*")) | set(Path("data/raw/notion-exports").glob("*/*")) | assets
    )
    sums = {}
    for f in files:
        if (
            not f.exists()
            or not f.stat().st_size
            or digest(f.read_bytes()) != f.name[-64:]
        ):
            failures.append(str(f))
        else:
            sums[str(f)] = f.name[-64:]
    if not rows:
        failures.append("empty dataset")
    if stats["errors"]:
        failures.append("malformed rows")
    if len(rows) != stats["expected"] or not stats["expected"]:
        failures.append("source count unconfirmed or mismatch")
    if stats["missing_bodies"]:
        failures.append("nested pages missing")
    if stats.get("pending_files"):
        failures.append("missing media")
    if not stats.get("exhausted"):
        failures.append("pagination not verified")
    conflicts = [
        r["source_record_id"]
        for r in rows
        if r["raw_properties"].get("BTAH") == [["0"]]
    ]
    dates = sorted(r["report_date"] for r in rows if r["report_date"])
    result = dict(
        task_zero_ids=conflicts,
        **stats,
        issues=failures,
        checksums=sums,
        exact_groups=exact,
        near_pairs=near,
    )
    dump(REPORT / "validation-report.json", result)
    paths = [JL, CSV, MD, DB, META, Path("data/sources.json")]
    status = "complete" if not failures else "partial" if rows else "blocked"
    actions = (
        "None"
        if status == "complete"
        else "Open the Academic table in Notion. If permitted, duplicate it into your workspace, export all rows as Markdown & CSV with subpages and files, then run uv run ielts-kb import-notion --input ./exports/ and uv run ielts-kb rebuild. If disabled, request an export from the owner."
    )
    methods = []
    if list(raw.glob("query*")):
        methods.append("Playwright public browser responses")
    if any("#" in ref for refs in meta["refs"].values() for ref in refs):
        methods.append("Notion CSV")
    report = {
        "dataset": K,
        "status": status,
        "methods": methods,
        "source": cfg["blacktim"][K],
        "historical_estimate": cfg["historical_estimates"][K],
        "alternate_view": cfg["alternate"][K],
        "pagination_exhausted": stats["exhausted"],
        "flat_view_ids": stats["flat_unique_ids"],
        "repeated_table_ids": stats["repeated_table_ids"],
        "task_zero_in_source": len(conflicts),
        "parsed_dates": len(dates),
        "date_range": [dates[0], dates[-1]] if dates else None,
        "acquired_at_range": [
            min(r["acquired_at"] for r in rows),
            max(r["acquired_at"] for r in rows),
        ]
        if rows
        else None,
        "passport_academic_task1": dict(
            cfg["passport_academic_task1"],
            dataset="passport-academic-task1",
            method="metadata only",
            url=cfg["ielts-passport"]["academic"],
            status="blocked",
            records=0,
            action="Obtain provider permission or a licensed export.",
        ),
        "source_size_hint": stats["expected"],
        "records": len(rows),
        "unique_ids": len(set(ids)),
        "unique_questions": len(groups),
        "exact_duplicate_rows": len(rows) - len(groups),
        "near_pairs": len(near),
        "attachments": len(assets),
        "missing_bodies": stats["missing_bodies"],
        "repeated_observations": sum(len(v) - 1 for v in meta["refs"].values()),
        "bytes": sum(f.stat().st_size for f in files.union(paths) if f.exists()),
        "paths": [str(p.resolve()) for p in [raw, *paths, Path("data/attachments")]],
        "issues": failures,
        "manual_action": actions,
        "resume": "uv run ielts-kb acquire --resume",
        "reproduce": "uv run ielts-kb rebuild",
    }
    for name, obj in [
        ("acquisition-report", report),
        (
            "failed-sources",
            ([report] if failures else []) + [report["passport_academic_task1"]],
        ),
        ("dataset-inventory", [report, report["passport_academic_task1"]]),
    ]:
        dump(REPORT / (name + ".json"), obj)
    (REPORT / "acquisition-report.md").write_text(
        "# Academic Writing Task 2\n\n"
        + "\n".join(f"- **{k.replace('_', ' ')}**  {v}" for k, v in report.items())
        + "\n"
    )
    return report
