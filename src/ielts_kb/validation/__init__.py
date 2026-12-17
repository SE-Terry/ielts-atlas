import csv
import json
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from rapidfuzz import fuzz, process

from ielts_kb.normalization import digest
from ielts_kb.storage import (
    DB,
    cfg,
    dump,
    flat,
    model,
    records,
    table,
)
from ielts_kb.storage import paths as dataset_paths

REPORT = Path("reports")


def check(K):
    JL, CSV, MD, META = dataset_paths(K)
    rows = records(K)
    meta = json.loads(META.read_text())
    stats = meta["stats"]
    from ielts_kb.storage import PROC, partitions

    failures = []
    extra = []
    for folder, items in partitions(K, rows):
        jl = folder / "questions.jsonl"
        csvfile = folder / "questions.csv"
        md = PROC / "knowledge-base" / f"{K}-{folder.name}.md"
        extra.extend([jl, csvfile, md])
        if (
            not jl.exists()
            or [json.loads(line) for line in jl.read_text().splitlines()] != items
        ):
            failures.append(str(jl))
        if not csvfile.exists():
            failures.append(str(csvfile))
        else:
            with csvfile.open(encoding="utf-8-sig", newline="") as f:
                if list(csv.DictReader(f)) != [
                    {key: str(v) if v is not None else "" for key, v in flat(r).items()}
                    for r in items
                ]:
                    failures.append(str(csvfile))
        if not md.exists() or md.read_text().count("[Source](") != len(items):
            failures.append(str(md))
    if not MD.exists() or MD.read_text().count("[Source](") != len(rows):
        failures.append(str(MD))
    groups = defaultdict(list)
    prompts = defaultdict(list)
    for r in rows:
        try:
            model(K).model_validate(r)
        except ValueError as e:
            failures.append(str(e)[:300])
        text = " ".join((r.get("question") or r.get("word", "")).split())
        prompts[text].append(r["id"])
        key = (
            (
                text,
                r.get("guideword"),
                r.get("part_of_speech"),
                r.get("base_word"),
                tuple(r.get("topics", [])),
            )
            if "word" in r
            else text
        )
        groups[key].append(r["id"])
    exact = [v for v in groups.values() if len(v) > 1]
    near = []
    keys = list(prompts)
    for i, q in enumerate(keys):
        for other, score, _ in process.extract_iter(
            q, keys[i + 1 :], scorer=fuzz.ratio, score_cutoff=90
        ):
            near.append([prompts[q], prompts[other], round(score, 2)])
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
                    f"select record_json from {table(K)} where dataset=? order by rowid",
                    (K,),
                )
            ] != rows:
                failures.append("SQLite mismatch")
            refs = {(i, ref) for i, values in meta["refs"].items() for ref in values}
            if (
                set(
                    db.execute(
                        "SELECT record_id,location FROM record_provenance JOIN identities ON id=record_id WHERE dataset=?",
                        (K,),
                    )
                )
                != refs
            ):
                failures.append("provenance mismatch")
            for _, ref in sorted(refs):
                if not Path(ref.split("#")[0]).is_file():
                    failures.append("missing raw response")
                    break
    except (OSError, sqlite3.Error) as e:
        failures.append(str(e))
    assets = {Path(a) for r in rows for a in r["attachments"]}
    raw = Path("data/raw/blacktim", K)
    files = (
        set(raw.glob("*")) | set(Path("data/raw/notion-exports", K).glob("*")) | assets
    )
    sums = {}
    for f in sorted(files):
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
    dates = sorted(r["report_date"] for r in rows if r.get("report_date"))
    result = dict(
        task_zero_ids=conflicts,
        **stats,
        issues=failures,
        checksums=sums,
        exact_groups=exact,
        near_pairs=near,
    )

    paths = [JL, CSV, MD, META, *extra]
    status = "complete" if not failures else "partial" if rows else "blocked"
    actions = (
        "None"
        if status == "complete"
        else f"Open the {K} table in Notion. If permitted, duplicate it into your workspace, export all rows as Markdown & CSV with subpages and files, then run uv run ielts-kb import-notion --dataset {K} --input ./exports/ and uv run ielts-kb rebuild. If disabled, request an export from the owner."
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
        "historical_estimate": cfg["historical_estimates"].get(K),
        "alternate_view": cfg["alternate"].get(K),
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
        "source_size_hint": stats["expected"],
        "records": len(rows),
        "unique_ids": len(set(ids)),
        "unique_records": len(groups),
        ("unique_headwords" if len(K) == 2 else "unique_questions"): len(prompts),
        "breakdown": dict(
            Counter(
                str(r.get("task", r.get("part", r.get("cefr_level")))) for r in rows
            )
        ),
        "validation": "passed" if not failures else "failed",
        "exact_duplicate_rows": len(rows) - len(groups),
        "near_pairs": len(near),
        "attachments": len(assets),
        "missing_bodies": stats["missing_bodies"],
        "repeated_observations": sum(len(v) - 1 for v in meta["refs"].values()),
        "bytes": sum(f.stat().st_size for f in files.union(paths) if f.exists()),
        "paths": [str(p.resolve()) for p in [raw, *paths, Path("data/attachments")]],
        "issues": failures,
        "manual_action": actions,
        "resume": f"uv run ielts-kb acquire --dataset {K} --resume",
        "reproduce": "uv run ielts-kb rebuild",
    }
    if K == "speaking":
        report["prompt_lines_by_part"] = {
            str(p): sum(len(r["questions"]) for r in rows if r["part"] == p)
            for p in (1, 3)
        }
        report["cue_cards"] = sum(bool(r["cue_card"]) for r in rows)
        report["missing_topics"] = sum(not r["topic"] for r in rows)
        report["count_note"] = (
            "The historical estimate refers to questions. Notion counts rows. Individual prompt lines are derived from Text, with Part 2 counted separately as cue cards. No explicit card-to-discussion relation exists."
        )
    if K == "general-training":
        report["count_note"] = (
            "The table supplied 200 initial records. A browser sync response supplied the remaining 86. One is_template page is excluded. Both task totals match the source."
        )
    if (
        K == "academic-writing-task2"
        and Path("data/baseline/reports/acquisition-report.json").exists()
    ):
        old = json.loads(
            Path("data/baseline/reports/acquisition-report.json").read_text()
        )
        report["prior_bytes_with_standalone_sqlite"] = old["bytes"]
        report["count_note"] = (
            "Three HTTP 429 responses preceded HTTP 200 on the same alternate view. Logs show 945 records followed by five successful nested page loads. The shared SQLite database is now counted once across datasets."
        )
    return report, result


def validate():
    inventory = []
    details = {}
    events = Path("logs/events.jsonl")
    logs = (
        [json.loads(line) for line in events.read_text().splitlines()]
        if events.exists()
        else []
    )
    question_sources = defaultdict(lambda: defaultdict(list))
    for k, url in cfg["blacktim"].items():
        if dataset_paths(k)[3].exists():
            report, details[k] = check(k)
            if len(k) > 2:
                for row in records(k):
                    question_sources[" ".join(row["question"].split())][k].append(
                        row["id"]
                    )
        else:
            if not logs:
                continue
            report = {
                "dataset": k,
                "source": url,
                "status": "blocked",
                "records": 0,
                "validation": "failed",
                "issues": ["No local snapshot"],
                "manual_action": f"uv run ielts-kb import-notion --dataset {k} --input ./exports/",
            }
            details[k] = {"issues": report["issues"]}
        report["http_history"] = [
            e for e in logs if e["dataset"] == k and ("status" in e or "error" in e)
        ]
        inventory.append(report)
    overlaps = [
        dict(datasets) for datasets in question_sources.values() if len(datasets) > 1
    ]
    details["cross_dataset_exact_questions"] = overlaps
    passport = dict(
        cfg["passport_academic_task1"],
        dataset="passport-academic-task1",
        method="metadata only",
        url=cfg["ielts-passport"]["academic"],
        status="blocked",
        records=0,
        action="Obtain provider permission or a licensed export.",
    )
    failed = [r for r in inventory if r["status"] != "complete"]
    combined = (
        dict(inventory[0])
        if len(inventory) == 1
        else {
            "status": "partial" if failed else "complete",
            "records": sum(r["records"] for r in inventory),
            "datasets": inventory,
        }
    )
    combined.update(
        cross_dataset_exact_questions=len(overlaps),
        passport_academic_task1=passport,
        sqlite=str(DB.resolve()),
        total_bytes=sum(r.get("bytes", 0) for r in inventory)
        + sum(p.stat().st_size for p in [DB, Path("data/sources.json")] if p.exists()),
    )
    combined["passport_metadata"] = cfg["ielts-passport"]
    dump(REPORT / "acquisition-report.json", combined)
    dump(REPORT / "validation-report.json", details)
    dump(REPORT / "dataset-inventory.json", inventory + [passport])
    dump(REPORT / "failed-sources.json", failed + [passport])
    with (REPORT / "acquisition-report.md").open("w") as f:
        print("# BlackTim acquisition\n", file=f)
        print(
            f"Total {combined['total_bytes']:,} bytes including shared SQLite and registry. Per-source sizes exclude shared files.\n\nDatabase `{DB.resolve()}`\n",
            file=f,
        )
        print(
            "| Dataset | Source | Rows | Unique | Exact repeats | Near pairs | Missing pages | Files | Bytes | Validation | Status |",
            file=f,
        )
        print("|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|", file=f)
        for r in inventory:
            print(
                "| "
                + " | ".join(
                    str(r.get(key, "—"))
                    for key in (
                        "dataset",
                        "source_size_hint",
                        "records",
                        "unique_records",
                        "exact_duplicate_rows",
                        "near_pairs",
                        "missing_bodies",
                        "attachments",
                        "bytes",
                        "validation",
                        "status",
                    )
                )
                + " |",
                file=f,
            )
        print(
            f"\n{len(overlaps)} exact question texts occur across datasets. See validation-report.json for IDs. Vocabulary uniqueness includes the headword, base word, guideword, part of speech and topics. Near pairs compare distinct prompts or headwords at 90% similarity.\n",
            file=f,
        )
        print(
            "IELTS Passport is metadata only. All registered links remain in data/sources.json.\n",
            file=f,
        )
        for r in inventory + [passport]:
            print("## " + r["dataset"] + "\n", file=f)
            for key, value in r.items():
                if key == "http_history":
                    from datetime import UTC, datetime

                    for e in value:
                        when = datetime.fromtimestamp(e["time"], UTC).isoformat(
                            timespec="seconds"
                        )
                        print(
                            f"- {when}  {e.get('status', e.get('error'))}  {e.get('url', '')}",
                            file=f,
                        )
                elif key != "dataset" and value is not None:
                    print(f"- **{key.replace('_', ' ')}**  {value}", file=f)
            print(file=f)
    return combined
