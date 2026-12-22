"""Add independently reviewed practice to a new isolated catalogue revision only."""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

from inventory import validate

TYPES = {
    "tf": "TFNG",
    "yn": "YNNG",
    "mc": "Multiple choice",
    "features": "Matching features",
    "info": "Matching information",
    "locations": "Matching features (locations)",
    "diagramword": "Diagram labels (words)",
    "tablebank": "Table completion (letters)",
    "sentence": "Sentence completion",
    "diagram": "Diagram labels",
    "pair": "Matching features",
    "head": "Matching headings",
    "short": "Short answer",
    "flow": "Flow-chart completion",
    "flowbank": "Flow-chart completion (letters)",
    "table": "Table completion",
    "notes": "Note completion",
    "form": "Form completion",
    "map": "Map labelling",
    "summary": "Summary completion",
    "bank": "Summary completion (letters)",
    "endings": "Matching sentence endings",
}
ORDER = [
    "sources",
    "assets",
    "documents",
    "canonical",
    "prompts",
    "scripts",
    "assessment",
    "phrases",
    "papers",
    "sections",
    "blocks",
    "items",
    "senses",
    "lexemes",
    "vocabulary",
    "candidates",
    "forms",
]


def check(r, total):
    pages, ends, keys = r["pages"], r["ends"], r["keys"]
    audio = r["area"] == "Listening"
    if (
        r.get("eligible") is not True
        or not r.get("review")
        or not re.fullmatch(r"[a-z0-9-]+", r["id"])
    ):
        raise ValueError("Unapproved")
    if r["area"] not in (
        "Listening",
        "Academic Reading",
        "General Training Reading",
    ) or audio != bool(r.get("audio")):
        raise ValueError("Skill mismatch")
    if (
        not ends
        or len(pages) != len(ends) + 1
        or pages != sorted(set(pages))
        or pages[0] < 1
        or pages[-1] > total + 1
    ):
        raise ValueError("Page bounds")
    part = r.get("part")
    offset = 0
    if part is not None:
        if (
            not audio
            or type(part) is not int
            or part not in range(1, 5)
            or r["source"] != "cambridge-19"
            or len(keys) != 10
            or not re.fullmatch(rf"family-c19-t[1-4]-p{part}", r["id"])
            or len(r.get("scriptText", "").strip()) < 1500
        ):
            raise ValueError("Incomplete independent part")
        offset = (part - 1) * 10
    if (
        ends != sorted(set(ends))
        or ends[-1] != offset + len(keys)
        or any(not k.strip() for k in keys)
    ):
        raise ValueError("Key mismatch")
    if r["source"] != "govuk-atlas":
        if (
            not pages[-1] <= r["keyPage"] <= total
            or ends[-1] != (part * 10 if part else 40)
            or len(ends) != (1 if audio else 3)
        ):
            raise ValueError("Paper boundaries")
        if audio and not pages[-1] <= r["script"][0] <= r["script"][1] < r["keyPage"]:
            raise ValueError("Transcript bounds")
    groups = []
    first = 1 + offset
    for pair in r["groups"].split(","):
        last, typ = pair.split(":")
        last = int(last)
        if first > last or any(first <= end < last for end in ends):
            raise ValueError("Invalid group boundary")
        groups.append((first, last, typ, TYPES[typ]))
        first = last + 1
    if first != offset + len(keys) + 1:
        raise ValueError("Uncovered answers")
    return groups


def paper_range(r):
    return r["area"] == "Academic Reading" and (r["pages"], r["keyPage"]) in [
        ([15, 19, 24, 29], 120),
        ([39, 43, 47, 51], 122),
        ([61, 65, 69, 74], 124),
        ([83, 87, 91, 95], 126),
    ]


def prepare(root, records, write):
    from collections import defaultdict

    tables = defaultdict(list)
    docs = {}
    for r in records:
        source = r["source"]
        original = source == "govuk-atlas"
        base = root / "cam"
        pdf = r["pdf"]
        path = root / "external/workplace.pdf" if original else base / (pdf + ".pdf")
        if not re.fullmatch("[a-f0-9]{64}", pdf):
            raise ValueError("Invalid PDF digest")
        if pdf not in docs:
            if not original and source not in (
                "cambridge-3",
                "cambridge-21",
                "cambridge-19",
            ):
                raise ValueError("Unreviewed source")
            docs[pdf] = (path, validate(path), source, set(), r.get("link"))
            tables["sources"].append(
                (
                    source,
                    "GOV.UK and IELTS Atlas" if original else "Cambridge",
                    r.get("rights", "Authenticated family practice and scoring only"),
                    r.get("link"),
                )
            )
        _, meta, owner, pages, _ = docs[pdf]
        groups = check(r, meta["pages"])
        student = set(range(r["pages"][0], r["pages"][-1]))
        if not meta["valid"] or owner != source or pages & student:
            raise ValueError("Bad or duplicate PDF range")
        pages.update(student)
        keypage = r.get("keyPage")
        if keypage and any(
            keypage in range(x["pages"][0], x["pages"][-1])
            for x in records
            if x["pdf"] == pdf
        ):
            raise ValueError("Key exposure")
        audio = r.get("audio")
        transcript = None
        part = r.get("part")
        offset = (part - 1) * 10 if part else 0
        if source == "cambridge-19":
            if not part and not paper_range(r):
                raise ValueError("Unapproved Reading pages")
            if part:
                c19_listening = {
                    "t1": ([[9, 10], [10, 12], [12, 14], [14, 15]], 119),
                    "t2": ([[32, 34], [34, 36], [36, 38], [38, 39]], 121),
                    "t3": ([[54, 56], [56, 58], [58, 60], [60, 61]], 123),
                    "t4": ([[77, 78], [78, 80], [80, 82], [82, 83]], 125),
                }
                m_t = re.fullmatch(rf"family-c19-(t[1-4])-p{part}", r["id"])
                if not m_t:
                    raise ValueError("Unapproved Listening pages")
                exp_pages, exp_key = c19_listening[m_t.group(1)]
                if r["pages"] != exp_pages[part - 1] or r["keyPage"] != exp_key:
                    raise ValueError("Unapproved Listening pages")
        if audio:
            if not re.fullmatch("[a-f0-9]{64}", audio) or audio in docs:
                raise ValueError("Audio identity")
            recording = base / (audio + ".mp3")
            check_audio = validate(recording)
            if (
                not check_audio["valid"]
                or check_audio["kind"] != "audio"
                or check_audio["seconds"] < (300 if part else 1200)
                or (
                    part
                    and r.get("segment") != [0, round(check_audio["seconds"] * 1000)]
                )
            ):
                raise ValueError("Incomplete recording")
            docs[audio] = (recording, check_audio, source, set(), None)
            lo, hi = r["script"]
            transcript = (
                r["scriptText"]
                if part
                else subprocess.check_output(
                    ["pdftotext", "-layout", "-f", str(lo), "-l", str(hi), path, "-"],
                    text=True,
                )
            )
            if len(transcript) < (1500 if part else 5000):
                raise ValueError("Missing transcript")
            transcript = (
                "Publisher script · extracted text may contain OCR errors.\n"
                + transcript
            )
        paper = r["id"] if len(r["ends"]) == 3 else None
        if paper:
            tables["identities"].append((paper, "papers"))
            tables["papers"].append((paper, source, r["area"], pdf, r["name"], True))
        prev = offset
        for index, end in enumerate(r["ends"]):
            a, b = r["pages"][index : index + 2]
            sid = f"{paper}-s{index + 1}" if paper else r["id"]
            tables["identities"].append((sid, "listening" if audio else "reading"))
            passage = r.get("passage")
            if paper:
                if source == "cambridge-19":
                    passage = "\n".join(
                        (root / "academic" / f"{pdf[:4]}-{n}.txt").read_text()
                        for n in range(a, b)
                    )
                else:
                    passage = subprocess.check_output(
                        [
                            "pdftotext",
                            "-layout",
                            "-f",
                            str(a),
                            "-l",
                            str(b - 1),
                            path,
                            "-",
                        ],
                        text=True,
                    )
                if len(passage) < 500:
                    raise ValueError("Missing passage")
            tables["sections"].append(
                (
                    sid,
                    source,
                    pdf,
                    a,
                    b - 1,
                    paper,
                    r["area"],
                    passage,
                    transcript,
                    audio,
                    None if original else pdf,
                    "\n".join(r["keys"][prev - offset : end - offset]),
                )
            )
            for first, last, code, kind in groups:
                if not prev < first <= end:
                    continue
                gid = f"{sid}-g{first}"
                hint = {
                    "tf": "Choose TRUE, FALSE or NOT GIVEN.",
                    "yn": "Choose YES, NO or NOT GIVEN.",
                    "pair": "Enter both letters separated by a comma in each box.",
                }.get(code, "")
                instructions = r.get(
                    "instructions",
                    f"Questions {first}–{last}. Follow the instructions, word limits and choices on the source pages. {hint}".strip(),
                )
                tables["blocks"].append(
                    (gid, sid, instructions, kind, True, first, last)
                )
                for n in range(first, last + 1):
                    tables["items"].append(
                        (f"{sid}-q{n}", gid, n, r["keys"][n - 1 - offset], None)
                    )
            prev = end
    for h, (p, meta, source, pages, link) in docs.items():
        if (
            p.is_symlink()
            or hashlib.file_digest(p.open("rb"), "sha256").hexdigest() != h
        ):
            raise ValueError("Digest mismatch")
        rel = f"{h[:2]}/{h}{p.suffix}"
        target = root / "assets" / rel
        if write:
            target.parent.mkdir(exist_ok=True)
            if not target.exists():
                tmp = target.with_suffix(".partial")
                with tmp.open("wb") as f, p.open("rb") as src:
                    shutil.copyfileobj(src, f)
                tmp.replace(target)
            if hashlib.file_digest(target.open("rb"), "sha256").hexdigest() != h:
                raise ValueError("Stored digest mismatch")
        tables["assets"].append(
            (
                h,
                rel,
                p.stat().st_size,
                "application/pdf" if pages else "audio/mpeg",
                meta.get("seconds"),
                "pages" if pages else "file",
                sorted(pages),
            )
        )
        tables["documents"].append(
            (h, source, "practice", h, link or "Owner intake", source + p.suffix, None)
        )
    return tables


def checked_academic(records, digests):
    """Pin reviewed input, including order, page ranges, audio, transcripts and keys."""
    if not records or len(records) != len(digests):
        raise ValueError("Incomplete academic review")
    actual = {
        row["id"]: hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest()
        for row in records
    }
    if actual != digests:
        raise ValueError("Academic dependencies changed since review")
    return records


def main():
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    from psycopg.types.json import Jsonb

    root = Path(os.environ["K"]).resolve()
    conf = dict(
        line.split("=", 1)
        for line in Path(".env.dev").read_text().splitlines()
        if "=" in line
    )
    conn = conninfo_to_dict(conf["DATABASE_URL"])
    if (
        (conn["host"], conn["port"], conn["dbname"])
        != ("127.0.0.1", "55472", "atlas_test_knowledge_preview")
        or conn.keys() - {"host", "port", "user", "password", "dbname"}
        or (root / "assets").resolve() != Path(conf["ASSET_ROOT"])
    ):
        raise ValueError("Isolation guard")
    records = json.loads((root / "cam/review.json").read_text()) + [
        json.loads((root / "external/practice.json").read_text())
    ]
    academic = root / "academic/review.json"
    if academic.exists():
        records.extend(
            checked_academic(
                json.loads(academic.read_text()),
                json.loads(academic.with_name("checked.json").read_text()),
            )
        )
    write = sys.argv[1:] == ["--apply-dev"]
    tables = prepare(root, records, write)
    if academic.exists():
        from visuals import add_visuals

        add_visuals(root, tables, write)
    base = json.loads(Path("reports/start.json").read_text())["publication"][0]["v"]
    v = hashlib.sha256(
        json.dumps([base, records, tables], sort_keys=True).encode()
    ).hexdigest()
    print(v, {t: len(entries) for t, entries in tables.items()})
    if not write:
        return
    with psycopg.connect(**conn) as db, db.cursor() as cur:
        cur.execute("select pg_advisory_xact_lock(18234)")
        current, manifest = cur.execute(
            "select v,manifest from publication join versions using(v) for update"
        ).fetchone()
        if current == v:
            return
        if (
            (
                current != base
                and (
                    manifest.get("practiceBase") != base
                    or manifest.get("practiceReview") != current
                    or manifest.get("curated")
                )
            )
            or set(manifest["counts"]) != set(ORDER)
            or cur.execute("select count(*) from catalog_edits").fetchone()[0]
        ):
            raise ValueError("Reconcile catalogue first")
        if current != base:
            base_manifest = cur.execute(
                "select manifest from versions where v=%s", (base,)
            ).fetchone()[0]
            for table in ("sections", "papers"):
                before = {
                    r[0]
                    for r in cur.execute(
                        f"select id from {table} where v=%s except select id from {table} where v=%s",
                        (current, base),
                    )
                }
                if not before.issubset({r[0] for r in tables[table]}):
                    raise ValueError("Unexpected withdrawal")
            manifest = base_manifest
        manifest.update(practiceBase=base, practiceReview=v)
        for t in ORDER:
            manifest["counts"][t] += len(tables[t])
        cur.execute(
            "insert into versions(v,manifest) values(%s,%s)", (v, Jsonb(manifest))
        )
        cur.executemany(
            "insert into identities values(%s,%s) on conflict do nothing",
            tables["identities"],
        )
        for t in ORDER:
            cols = cur.execute(
                "select column_name from information_schema.columns where table_schema='public' and table_name=%s order by ordinal_position",
                (t,),
            ).fetchall()
            if cols[0] != ("v",):
                raise ValueError("Unexpected schema")
            names = ",".join('"' + c + '"' for (c,) in cols[1:])
            cur.execute(
                f"insert into {t} select %s,{names} from {t} where v=%s", (v, base)
            )
            if tables[t]:
                cur.executemany(
                    f"insert into {t} values ({','.join(['%s'] * len(cols))})",
                    [(v, *row) for row in tables[t]],
                )
            if (
                cur.execute(f"select count(*) from {t} where v=%s", (v,)).fetchone()[0]
                != manifest["counts"][t]
            ):
                raise ValueError(t)
        cur.execute("update publication set v=%s where v=%s", (v, current))


if __name__ == "__main__":
    main()
