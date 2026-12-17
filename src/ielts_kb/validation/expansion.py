import csv
import json
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image
from rapidfuzz import fuzz

from ielts_kb.acquisition.resources import SOURCES, checksum, manifest
from ielts_kb.normalization.catalog import CAT, Prompt, Script
from ielts_kb.normalization.lexicon import LEVELS, LEX
from ielts_kb.schemas.resources import Group, Section
from ielts_kb.storage import DB, cfg, dump, paths, records
from ielts_kb.storage.atlas import COLUMNS, path, rows

R = Path("reports")


def load(p):
    return json.loads(p.read_text())


def source_inventory():
    registry = {}
    for k, url in cfg["blacktim"].items():
        data = records(k) if paths(k)[0].exists() else []
        registry[k] = {
            "name": k,
            "type": "notion_database",
            "publisher": "BlackTim",
            "origin": url,
            "method": "public browser",
            "permission": "personal study only",
            "classification": "BlackTim",
            "records": len(data),
            "assets": 0,
            "status": "complete"
            if data and load(paths(k)[3])["stats"]["exhausted"]
            else "partial"
            if data
            else "discovered",
            "raw": f"data/raw/blacktim/{k}",
            "verified": max((x["acquired_at"] for x in data), default="")[:10],
        }
    for k, s in SOURCES.items():
        entries = list(manifest(k).values())
        errors = [x["error"] for x in entries if "error" in x]
        private = sum(bool(x.get("private")) for x in entries)
        valid = [x for x in entries if x.get("path") and not x["private"]]
        count = len(valid)
        registry[k] = {key: value for key, value in s.items() if key != "resources"}
        registry[k].update(
            method="local copy"
            if s["type"] == "local_directory"
            else "direct download",
            records=count,
            private=private,
            assets=len({x["sha256"] for x in valid}),
            errors=errors,
            status=("partial" if count else "restricted")
            if errors
            else "complete"
            if count
            else "unavailable",
            raw=f"data/raw/resources/{k}",
            normalized=str(LEX if k == "oewn" else CAT),
        )
    for k, (status, url, note) in cfg["research"].items():
        registry[k] = {
            "name": k,
            "type": "public_website",
            "origin": url,
            "status": status,
            "limitations": note,
            "method": "metadata only",
            "records": 0,
            "assets": 0,
            "verified": "2026-12-17",
        }
    registry["ielts-passport"]["references"] = cfg["ielts-passport"]
    return registry


def report(name, obj):
    dump(R / (name + ".json"), obj)


def validate():
    errors = []

    def check(ok, note):
        if not ok:
            errors.append(note)

    registry = source_inventory()
    for k in cfg["blacktim"]:
        check(registry[k]["status"] == "complete", k + " incomplete")
    docs = list(rows("documents"))
    assets = {x["id"]: x for x in rows("assets")}
    masks = {x["asset"] for x in docs}
    private = set()
    for k in SOURCES:
        for x in manifest(k).values():
            if "path" not in x:
                continue
            p = Path(x["path"])
            check(
                p.is_file()
                and p.stat().st_size == x["size"]
                and checksum(p) == x["sha256"],
                str(p),
            )
            if x["private"]:
                private.add(x["sha256"])
            if k == "legacy-msg":
                check(
                    Path(x["origin"]).is_file()
                    and checksum(Path(x["origin"])) == x["sha256"],
                    "local source changed",
                )
    check(not masks.intersection(private), "private document in public catalog")
    check(masks == assets.keys(), "asset coverage")
    for x in assets.values():
        if x["mime"].startswith("image/"):
            with Image.open(x["path"]) as im:
                im.verify()
        if x["mime"].startswith("audio/"):
            check((x["duration"] or 0) > 0, x["path"])
    sizes = Counter()
    counts = Counter()
    for a in assets.values():
        group = a["mime"].split("/")[0]
        sizes[group] += a["size"]
        counts[group] += 1
    integrity = {
        "distinct": len(assets),
        "bytes": sum(sizes.values()),
        "by_type": counts,
        "bytes_by_type": sizes,
        "duplicate_files": len(docs) - len(assets),
        "private_files": len(private),
        "issues": errors.copy(),
    }
    for item in docs:
        if item["extraction"] == "ocr" and not "".join(item["pages"]).strip():
            errors.append("missing OCR " + item["id"])
    report("asset-integrity-report", integrity)
    db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    check(
        db.execute("pragma integrity_check").fetchone() == ("ok",)
        and not db.execute("pragma foreign_key_check").fetchall(),
        "SQL integrity",
    )
    totals = {}
    for k in COLUMNS:
        values = list(rows(k))
        totals[k] = len(values)
        check(len(values) == len({v["id"] for v in values}), k + " repeated IDs")
        check(
            [
                json.loads(v)
                for (v,) in db.execute(f'SELECT record_json FROM "{k}" ORDER BY rowid')
            ]
            == values,
            k + " sqlite mismatch",
        )
        if path(k).with_suffix(".csv").exists():
            with (
                path(k).with_suffix(".csv").open(encoding="utf-8-sig", newline="") as f
            ):
                check(
                    list(csv.DictReader(f))
                    == [
                        {key: str(v) if v is not None else "" for key, v in row.items()}
                        for row in values
                    ],
                    k + " csv mismatch",
                )
        for v in values:
            if k in ("sections", "prompts", "scripts", "groups"):
                {
                    "sections": Section,
                    "prompts": Prompt,
                    "scripts": Script,
                    "groups": Group,
                }[k].model_validate(v)
            if k == "matches":
                check(
                    (v["status"] == "exact_match") == (v["sense_id"] is not None),
                    v["id"],
                )
                if v["sense_id"]:
                    check(v["candidate_ids"] == [v["sense_id"]], v["id"])
            if k == "assessment":
                check(
                    v["asset"] in masks
                    and (v["pdf_created"] or v["topic"] == "scoring"),
                    v["topic"],
                )
            if k == "scripts":
                check(
                    v["comments"]
                    and (v["answer"] or v["asset"])
                    and v["score"] is not None,
                    v["id"],
                )
            if k == "documents":
                check(
                    v["source"] in registry and v["permission"] and v["origin"], v["id"]
                )
    check(
        totals["matches"] == sum(len(records(k)) for k in LEVELS), "vocabulary coverage"
    )
    check(
        not db.execute(
            "select id from items where answer is null or trim(answer)=''"
        ).fetchall(),
        "missing answers",
    )
    check(
        not db.execute(
            "select id from matches where sense_id is not null and not exists(select 1 from candidates where entry_id=matches.id and sense_id=matches.sense_id)"
        ).fetchall(),
        "sense link",
    )
    check(
        not db.execute(
            "select id from senses where json_array_length(record_json,'$.definitions')=0"
        ).fetchall(),
        "empty definition",
    )
    baseline = Path("data/phase1/ielts.sqlite")
    if baseline.exists():
        db.execute("attach database ? as prior", (str(baseline),))
        for table in [
            "writing_questions",
            "speaking_questions",
            "vocabulary_entries",
            "record_provenance",
            "acquisition_runs",
            "identities",
        ]:
            check(
                not db.execute(
                    f"SELECT * FROM prior.{table} EXCEPT SELECT * FROM main.{table} LIMIT 1"
                ).fetchone(),
                "lost baseline " + table,
            )
    db.close()
    byasset = {x["asset"]: x for x in docs}
    for p in rows("prompts"):
        if p["ready"] and p["area"] == "Academic Writing Task 1":
            check(
                p["asset"] in byasset
                and p["visual"]
                and 1 <= p["page"] <= len(byasset[p["asset"]]["pages"]),
                p["id"],
            )
    tests = list(rows("tests"))
    sections = {r["id"]: r for r in rows("sections")}
    answers = defaultdict(list)
    for r in rows("items"):
        answers[r["group_id"]].append(r["number"])
    groups = list(rows("groups"))
    for g in groups:
        sec = sections[g["section_id"]]
        check(answers[g["id"]] == list(range(g["first"], g["last"] + 1)), g["id"])
        if g["ready"]:
            check(
                sec["key_text"]
                and g["instructions_and_items"]
                and (
                    sec["passage"]
                    if sec["area"] != "Listening"
                    else sec["transcript"] and sec["audio"] in assets
                ),
                g["id"],
            )
    for t in tests:
        numbers = sorted(
            i
            for g in groups
            if sections[g["section_id"]]["test_id"] == t["id"]
            for i in answers[g["id"]]
        )
        if t["complete"]:
            check(numbers == list(range(1, 41)), t["name"])
    validation = {
        "passed": not errors,
        "issues": errors,
        "table_counts": totals,
        "baseline_compared": baseline.exists(),
        "private_assets_excluded": not masks.intersection(private),
    }
    report("phase2-validation-report", validation)
    summarize(registry, docs, integrity, sections, groups, tests, validation)
    return validation


def summarize(registry, docs, integrity, sections, groups, tests, validation):
    prompts = list(rows("prompts"))
    scripts = list(rows("scripts"))
    refs = defaultdict(list)
    near = []
    duplicate_scripts = defaultdict(list)
    for i, r in enumerate(prompts):
        refs[r["canonical_id"]].append(r["id"])
        if not r["original_id"]:
            for other in prompts[:i]:
                if (
                    r["area"] != other["area"]
                    or other["canonical_id"] == r["canonical_id"]
                ):
                    continue
                score = fuzz.ratio(
                    " ".join(r["text"].split()),
                    " ".join(other["text"].split()),
                    score_cutoff=85,
                )
                if score:
                    near.append([r["id"], other["id"], round(score, 2)])
    for s in scripts:
        if s["answer"]:
            duplicate_scripts[" ".join(s["answer"].split())].append(s["id"])
    duplicates = {
        "prompt_rows": len(prompts),
        "canonical_prompts": len(refs),
        "duplicate_prompt_rows": len(prompts) - len(refs),
        "repeated_references": {k: v for k, v in refs.items() if len(v) > 1},
        "near_pairs_added": near,
        "identical_script_texts": [v for v in duplicate_scripts.values() if len(v) > 1],
        "phase1": "See validation-report.json for baseline pairs.",
    }
    report("deduplication-report", duplicates)
    for k, s in registry.items():
        s.update(
            prompt_rows=sum(p["source"] == k for p in prompts),
            scripts=sum(p["source"] == k for p in scripts),
            categories=sorted({d["category"] for d in docs if d["source"] == k}),
            sections=sum(x["source"] == k for x in sections.values()),
        )
    for k in cfg["blacktim"]:
        registry[k].update(normalized=str(paths(k)[0]), categories=[k])
    report("source-inventory", registry)
    report(
        "source-eligibility",
        {
            "sources": registry,
            "policy": "Local study only. No automated IELTS Passport acquisition. No redistribution of licensed or private files.",
        },
    )
    report(
        "dataset-inventory",
        [
            x
            for x in load(R / "dataset-inventory.json")
            if x.get("dataset") in cfg["blacktim"]
        ]
        + [
            dict(dataset=k, **s)
            for k, s in registry.items()
            if k not in cfg["blacktim"]
        ],
    )
    coverage = {}

    def count(area, before, after, ready, unit):
        coverage[area] = {
            "before": before,
            "added": after - before,
            "final": after,
            "ready": ready,
            "unit": unit,
        }

    for area in sorted({p["area"] for p in prompts}):
        subset = [p for p in prompts if p["area"] == area]
        count(
            area,
            sum(bool(r["original_id"]) for r in subset),
            len(subset),
            len({p["canonical_id"] for p in subset if p["ready"]}),
            "source rows / distinct ready prompts",
        )
    for area in ("Academic Reading", "General Training Reading", "Listening"):
        subset = [g for g in groups if sections[g["section_id"]]["area"] == area]
        count(
            area,
            0,
            sum(g["last"] - g["first"] + 1 for g in subset),
            sum(g["last"] - g["first"] + 1 for g in subset if g["ready"]),
            "numbered items",
        )
    voc = (
        load(R / "vocabulary-enrichment-report.json")
        if (R / "vocabulary-enrichment-report.json").exists()
        else {}
    )
    n = sum(len(records(k)) for k in LEVELS)
    count("Vocabulary", n, n, None, "BlackTim entries")
    count(
        "Vocabulary enrichment",
        0,
        voc.get("statuses", {}).get("exact_match", 0),
        None,
        "resolved entries",
    )
    count(
        "Assessment",
        0,
        validation["table_counts"]["assessment"],
        None,
        "official resources",
    )
    count(
        "Grammar",
        0,
        sum(r["category"] == "grammar and writing" for r in docs),
        None,
        "reference books",
    )
    count(
        "Writing scripts",
        0,
        len(scripts),
        sum(s["question_id"] is not None for s in scripts),
        "source scripts / linked",
    )
    report("coverage-report", coverage)
    gaps = [
        "Three IDP Focus books require written permission. Original files are segregated and excluded. No standalone map Writing exercise is counted.",
        "No complete four-skill mocks. Listening consists of sample exercises, not a continuous 40-question test.",
        "Scanned scripts use original PDF pages and have no verified transcription. Standalone scripts without a matching prompt remain unlinked.",
        "Local OCR may contain errors. Images with insufficient instructions remain unready. Source dates printed in local images are unverified.",
        "No confirmed recent examination dates were added. Recent community reports and forecasts need permission and attribution review.",
        "Sense candidates are not definitions assigned to the entry. Resolve ambiguity manually.",
        "British Council standalone download restricted. IELTS Passport requires written permission.",
    ]
    size = sum(p.stat().st_size for p in Path("data").rglob("*") if p.is_file())
    summary = {
        "validation": validation,
        "coverage": coverage,
        "source_records": {k: s["records"] for k, s in registry.items()},
        "asset_summary": integrity,
        "total_data_bytes_including_backups": size,
        "complete_reading_papers": sum(x["complete"] for x in tests),
        "complete_mock_tests": 0,
        "ready_prompt_ids": len({p["canonical_id"] for p in prompts if p["ready"]}),
        "total_objective_items": sum(
            v["ready"] for v in coverage.values() if v["unit"] == "numbered items"
        ),
        "canonical_prompt_ids": len(refs),
        "duplicate_prompt_rows": len(prompts) - len(refs),
        "unavailable": {
            k: s["status"] for k, s in registry.items() if s["status"] != "complete"
        },
        "gaps": gaps,
    }
    report("phase2-acquisition-report", summary)
    with (R / "coverage-report.md").open("w") as f:
        print(
            "# Educational coverage\n\n| Area | Before | Added | Final | Ready or linked | Unit |\n|---|---:|---:|---:|---:|---|",
            file=f,
        )
        for k, v in coverage.items():
            print(
                "| "
                + k
                + " | "
                + " | ".join(str(x) if x is not None else "—" for x in v.values())
                + " |",
                file=f,
            )
        print("\n" + "\n".join("- " + g for g in gaps), file=f)
    with (R / "phase2-acquisition-report.md").open("w") as f:
        print((R / "coverage-report.md").read_text(), file=f)
        print("## Sources\n\n| Source | Records | Status |\n|---|---:|---|", file=f)
        for k, v in registry.items():
            print(f"| {k} | {v['records']} | {v['status']} |", file=f)
        print(
            f"\n{size:,} bytes including private copies and backups. {integrity['distinct']} distinct educational assets. {len(refs)} distinct prompt IDs. {summary['complete_reading_papers']} complete Reading papers. Validation passed = {validation['passed']}.\n\nReproduce offline with `uv run ielts-kb rebuild`.",
            file=f,
        )
