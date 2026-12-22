"""Academic-only additive catalogue publisher for Phase 9.8 unified integration.

Reuses Codex's verified publish.prepare(), checked_academic(), and visuals.add_visuals()
while strictly excluding newly processed General Training records (e.g., family-gt1,
family-gt2, workplace-leave-v1) so that the live General Training baseline in PostgreSQL
is preserved verbatim without expanding GT pathways.

Safety:
- Targets ONLY explicitly approved local/isolated development databases via --env-file.
- Refuses any non-loopback host, and the live database unless ATLAS_APPROVED_DATASET names
  exactly the version this run computes.
- Supports --dry-run (default) and --apply, and is idempotent on repeat runs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import publish
import visuals
import visuals_academic
import visuals_academic_phase910

EXCLUDED_GT_AREAS = {"General Training Reading", "General Training Writing"}
ALLOWED_LOCAL_HOSTS = {"127.0.0.1", "localhost"}
# The live database is also on loopback, so the host alone does not tell it apart.
PRODUCTION_PORT = "55437"
PRODUCTION_DB = "atlas"


def guard_target(conn: dict, target_version: str | None = None) -> None:
    """Refuse anything but an isolated database, unless the owner approved this exact version."""
    host, port, dbname = conn.get("host"), str(conn.get("port", "")), conn.get("dbname", "")
    if host not in ALLOWED_LOCAL_HOSTS or "prod" in dbname.lower():
        raise ValueError(f"Isolation guard refused target host={host} dbname={dbname}")
    if port != PRODUCTION_PORT and dbname != PRODUCTION_DB:
        return
    approved = os.environ.get("ATLAS_APPROVED_DATASET", "")
    if not re.fullmatch("[a-f0-9]{64}", approved):
        raise ValueError("Production needs ATLAS_APPROVED_DATASET set to the approved version")
    if target_version is not None and target_version != approved:
        raise ValueError(f"Computed version {target_version} is not the approved {approved}")

# Visually verified answer-key corrections caught during Phase 9.8B independent audit
# of Cambridge IELTS 19 rendered answer-key scans (PDF p.119, p.122, p.124, p.126).
# Original Codex academic/review.json is preserved read-only; corrections are applied
# in memory during unified Academic-only delta publication and recorded in manifest.
VERIFIED_KEY_CORRECTIONS: dict[str, dict[int, tuple[str, str, str]]] = {
    "family-ac19-2": {
        15: ("FALSE", "F", "cambridge-19 p.122 visual check: Q15 paragraph matching letter F"),
        18: ("FALSE", "F", "cambridge-19 p.122 visual check: Q18 paragraph matching letter F"),
    },
    "family-ac19-3": {
        33: ("FALSE", "F", "cambridge-19 p.124 visual check: Q33 summary letter matching F"),
    },
    "family-ac19-4": {
        15: ("FALSE", "F", "cambridge-19 p.126 visual check: Q15 paragraph matching letter F"),
    },
    "family-c19-t1-p3": {
        29: ("FALSE", "F", "cambridge-19 p.119 visual check: Q29 matching option letter F"),
    },
}

# Independently source-verified intact complete papers (40/40 positions verified directly
# against native PDF text or high-DPI visual scan audit with zero unresolved positions).
VERIFIED_COMPLETE_READING = [
    "165777262c191341614a4b8bd12d44b40a1cb3c4190ecf0c8d002795e82139be",
    "b5eaa92e9e4f36cc10ea3708b1d0531ee9a69d6ee23304df1833444120179cb4",
    "family-ac3-1",
    "family-ac3-2",
    "family-ac3-3",
    "family-ac3-4",
    "family-ac19-1",
    "family-ac19-2",
    "family-ac19-3",
    "family-ac19-4",
    "family-a1",
    "family-a2",
    "family-a3",
    "family-a4",
]
VERIFIED_COMPLETE_LISTENING = [
    "family-l1",
    "family-l2",
    "family-l3",
    "family-l4",
]


def link_cam19_complete_listening_papers(tables: dict[str, list]) -> list[str]:
    """Group the four parts of each Cambridge IELTS 19 Listening test into one paper; the 16 part ids do not change.

    These papers are complete for practice. They are not in VERIFIED_COMPLETE_LISTENING: most of the
    part recordings stop before the checking time the narrator announces, so using them under strict
    examination conditions needs a delivery review first.
    """
    sec_by_id = {row[0]: idx for idx, row in enumerate(tables["sections"])}
    linked: list[str] = []
    for test_no in range(1, 5):
        part_ids = [f"family-c19-t{test_no}-p{p}" for p in range(1, 5)]
        if not all(pid in sec_by_id for pid in part_ids):
            continue
        first_row = tables["sections"][sec_by_id[part_ids[0]]]
        source, pdf_sha = first_row[1], first_row[2]
        paper_id = f"family-c19-l{test_no}"
        tables["identities"].append((paper_id, "papers"))
        tables["papers"].append(
            (paper_id, source, "Listening", pdf_sha, f"Cambridge IELTS 19 Listening Test {test_no}", True)
        )
        for pid in part_ids:
            idx = sec_by_id[pid]
            row = list(tables["sections"][idx])
            row[5] = paper_id
            tables["sections"][idx] = tuple(row)
        linked.append(paper_id)
    return linked


def apply_verified_corrections(records: list[dict]) -> tuple[list[dict], list[dict]]:
    """Apply visually verified answer-key corrections in memory without mutating source files."""
    corrected: list[dict] = []
    log: list[dict] = []
    for rec in records:
        rid = rec.get("id")
        fixes = VERIFIED_KEY_CORRECTIONS.get(rid)
        if not fixes:
            corrected.append(rec)
            continue
        clone = json.loads(json.dumps(rec))
        offset = (int(clone["part"]) - 1) * 10 if clone.get("part") else int(clone.get("offset", 0))
        keys = clone["keys"]
        for qno, (expected_old, new_val, evidence) in fixes.items():
            idx = qno - 1 - offset
            if 0 <= idx < len(keys) and keys[idx] == expected_old:
                keys[idx] = new_val
                log.append(
                    {
                        "id": rid,
                        "question": qno,
                        "from": expected_old,
                        "to": new_val,
                        "evidence": evidence,
                    }
                )
        corrected.append(clone)
    return corrected, log


def load_env(path: Path) -> dict[str, str]:
    conf: dict[str, str] = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        conf[k.strip()] = v.strip()
    return conf


def collect_academic_records(
    root: Path, extra_manifest: Path | None = None
) -> tuple[list[dict], list[str]]:
    """Collect Codex's reviewed Academic records while filtering out newly added GT records."""
    cam_records = json.loads((root / "cam/review.json").read_text())
    academic_path = root / "academic/review.json"
    academic_records = publish.checked_academic(
        json.loads(academic_path.read_text()),
        json.loads(academic_path.with_name("checked.json").read_text()),
    )
    ext_records = [json.loads((root / "external/practice.json").read_text())]

    all_incoming = cam_records + ext_records + academic_records
    if extra_manifest and extra_manifest.exists():
        all_incoming.extend(json.loads(extra_manifest.read_text()))

    kept: list[dict] = []
    excluded_gt: list[str] = []
    for rec in all_incoming:
        if rec.get("area") in EXCLUDED_GT_AREAS:
            excluded_gt.append(str(rec.get("id")))
            continue
        kept.append(rec)
    return kept, excluded_gt


def missing_files(asset_root: Path, tables: dict) -> list[str]:
    """New files that ASSET_ROOT lacks, or holds with other content. Each is named by its SHA-256."""
    bad = []
    for digest, rel, *_ in tables["assets"]:
        path = asset_root / rel
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            bad.append(rel)
    return bad


def publish_academic_delta(
    env_path: Path,
    knowledge_root: Path,
    apply: bool = False,
    extra_manifest: Path | None = None,
    assembly_manifest: Path | None = None,
    include_phase910_visuals: bool = True,
) -> dict:
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    from psycopg.types.json import Jsonb

    conf = load_env(env_path)
    conn = conninfo_to_dict(conf["DATABASE_URL"])
    dbname = conn.get("dbname", "")
    guard_target(conn)
    asset_root = Path(conf["ASSET_ROOT"]).resolve()
    if not asset_root.is_dir():
        raise ValueError("ASSET_ROOT does not exist")

    records, excluded_gt = collect_academic_records(knowledge_root, extra_manifest)
    records, corrections_log = apply_verified_corrections(records)
    # Nothing is written here: the files must already be in ASSET_ROOT, whatever that folder is
    # called, and are checked below before the catalogue may name them.
    tables = publish.prepare(knowledge_root, records, write=False)
    linked_cam19_listening = link_cam19_complete_listening_papers(tables)
    visuals.add_visuals(knowledge_root, tables, write=False)
    visuals_academic.add_extra_academic_visuals(knowledge_root, tables, write=False)
    p910_visuals_added = (
        visuals_academic_phase910.add_phase910_academic_visuals(knowledge_root, tables, write=False)
        if include_phase910_visuals
        else {"map": 0, "process": 0}
    )
    absent = missing_files(asset_root, tables)

    listening_bounds: dict[str, dict] = {}
    assembly_candidates: list[str] = []
    if assembly_manifest and assembly_manifest.exists():
        am = json.loads(assembly_manifest.read_text())
        for item in am.get("parts", []):
            pid = item["id"]
            if item.get("recommendedBounds"):
                listening_bounds[pid] = {
                    "startMs": item["recommendedBounds"]["startMs"],
                    "endMs": item["recommendedBounds"]["endMs"],
                    "deliveryMode": item.get("deliveryMode"),
                    "assemblyCompatible": bool(item.get("assemblyCompatible")),
                }
            if item.get("assemblyCompatible") is True:
                assembly_candidates.append(pid)

    with psycopg.connect(**conn) as db, db.cursor() as cur:
        cur.execute("select pg_advisory_xact_lock(18234)")
        current, current_manifest = cur.execute(
            "select v, manifest from publication join versions using(v) for update"
        ).fetchone()
        base = current_manifest.get("practiceBase") or current
        base_manifest = cur.execute(
            "select manifest from versions where v=%s", (base,)
        ).fetchone()[0]

        v = hashlib.sha256(
            json.dumps(
                [
                    "academic-only-delta",
                    base,
                    records,
                    tables,
                    corrections_log,
                    linked_cam19_listening,
                    listening_bounds,
                    assembly_candidates,
                ],
                sort_keys=True,
            ).encode()
        ).hexdigest()

        guard_target(conn, v)

        summary = {
            "mode": "apply" if apply else "dry-run",
            "database": dbname,
            "baseVersion": base,
            "previousActiveVersion": current,
            "targetVersion": v,
            "idempotentHit": current == v,
            "academicRecordsIncluded": [r["id"] for r in records],
            "generalTrainingRecordsExcluded": excluded_gt,
            "answerKeyCorrectionsApplied": corrections_log,
            "linkedCam19CompleteListeningPapers": linked_cam19_listening,
            "phase910VisualsAdded": p910_visuals_added,
            "listeningAssemblyCandidates": assembly_candidates,
            "deltaCounts": {t: len(entries) for t, entries in tables.items()},
            "filesMissingOrDifferent": absent,
        }

        if not apply or current == v:
            return summary
        if absent:
            raise ValueError(f"{len(absent)} files are missing from ASSET_ROOT or differ; copy them first")

        if set(base_manifest["counts"]) != set(publish.ORDER):
            raise ValueError("Unexpected base manifest count keys")

        manifest = json.loads(json.dumps(base_manifest))
        manifest.update(
            practiceBase=base,
            practiceReview=v,
            academicOnlyDelta=True,
            excludedGeneralTraining=excluded_gt,
            answerKeyCorrections=corrections_log,
            listeningPartBounds=listening_bounds,
            # Structurally suitable parts only. Randomized assembly stays off until the owner approves
            # parts in exam_certifications, so verifiedPapers.assembly is always empty here.
            listeningAssemblyCandidates=assembly_candidates,
            verifiedPapers={
                "reading": VERIFIED_COMPLETE_READING,
                "listening": VERIFIED_COMPLETE_LISTENING,
                "assembly": [],
            },
        )
        for t in publish.ORDER:
            manifest["counts"][t] += len(tables[t])

        exists = cur.execute("select 1 from versions where v=%s", (v,)).fetchone()
        if not exists:
            cur.execute(
                "insert into versions(v, manifest) values(%s, %s)",
                (v, Jsonb(manifest)),
            )
            cur.executemany(
                "insert into identities values(%s, %s) on conflict do nothing",
                tables["identities"],
            )
            for t in publish.ORDER:
                cols = cur.execute(
                    "select column_name from information_schema.columns "
                    "where table_schema='public' and table_name=%s order by ordinal_position",
                    (t,),
                ).fetchall()
                if cols[0] != ("v",):
                    raise ValueError(f"Unexpected schema on {t}")
                names = ",".join('"' + c + '"' for (c,) in cols[1:])
                cur.execute(
                    f"insert into {t} select %s, {names} from {t} where v=%s",
                    (v, base),
                )
                if tables[t]:
                    cur.executemany(
                        f"insert into {t} values ({','.join(['%s'] * len(cols))})",
                        [(v, *row) for row in tables[t]],
                    )
                actual = cur.execute(
                    f"select count(*) from {t} where v=%s", (v,)
                ).fetchone()[0]
                if actual != manifest["counts"][t]:
                    raise ValueError(
                        f"Count mismatch on {t}: actual={actual} expected={manifest['counts'][t]}"
                    )
        cur.execute("update publication set v=%s where v=%s", (v, current))
        summary["published"] = True
        return summary


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Publish Academic-only additive catalogue delta to an isolated DB."
    )
    parser.add_argument(
        "--env-file",
        default=".env.phase9-unified",
        help="Path to isolated environment file",
    )
    parser.add_argument(
        "--knowledge-root",
        default=os.environ.get("K", "/mnt/data/ielts-atlas/phase9"),
        help="Path to private Phase 9 knowledge root",
    )
    parser.add_argument(
        "--extra-manifest",
        default=None,
        help="Optional path to additional verified Academic review records JSON",
    )
    parser.add_argument(
        "--assembly-manifest",
        default=None,
        help="Optional path to verified Listening part assembly-readiness manifest JSON",
    )
    parser.add_argument(
        "--no-phase910-visuals",
        action="store_true",
        help="Leave out the Phase 9.10 original Task 1 visuals",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Apply the Academic-only delta (default is dry-run)",
    )
    args = parser.parse_args()
    extra = Path(args.extra_manifest) if args.extra_manifest else None
    assembly = Path(args.assembly_manifest) if args.assembly_manifest else None
    result = publish_academic_delta(
        Path(args.env_file),
        Path(args.knowledge_root).resolve(),
        apply=args.apply,
        extra_manifest=extra,
        assembly_manifest=assembly,
        include_phase910_visuals=not args.no_phase910_visuals,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
