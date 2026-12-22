"""Bounded read-only catalogue audit. Supply a private psql wrapper as argv[1]."""

import collections
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from rapidfuzz import fuzz, process


def query(q):
    command = [
        "bash",
        sys.argv[1],
        "-c",
        "begin read only; select row_to_json(q) from (" + q + ")q; rollback",
    ]
    return [
        json.loads(x) for x in subprocess.check_output(command, text=True).splitlines()
    ]


def hist(rows, attr):
    return collections.Counter(str(row.get(attr)) for row in rows)


def near(rows):
    choices = {r["id"]: re.sub(r"\W+", " ", r["body"].lower()).strip() for r in rows}
    links = []
    for key in sorted(choices):
        value = choices.pop(key)
        if len(value) < 25:
            continue
        hit = process.extractOne(value, choices, scorer=fuzz.ratio, score_cutoff=90)
        if hit:
            links.append([key, hit[2], round(hit[1], 2)])
    return links


def run():
    root = Path(os.environ["M"]) / "data/processed/atlas"
    out = {}
    out["publication"] = query("select v from publication")
    out["processed"] = {}
    for file, table in [
        ("canonical_questions", "canonical"),
        ("tests", "papers"),
        ("groups", "blocks"),
    ] + [
        (t, t)
        for t in [
            "assets",
            "documents",
            "prompts",
            "scripts",
            "assessment",
            "phrases",
            "sections",
            "items",
        ]
    ]:
        raw = [json.loads(line)["id"] for line in (root / (file + ".jsonl")).open()]
        db = {
            x["id"] for x in query(f"select id from {table} join publication using(v)")
        }
        out["processed"][file] = {
            "raw": len(raw),
            "duplicates": len(raw) - len(set(raw)),
            "published": len(db),
            "missing": sorted(set(raw) - db),
            "extra": sorted(db - set(raw)),
        }
    out["sources"] = query(
        "select id,publisher,permission,link,(select count(*) from documents d where d.v=s.v and d.source=s.id) documents,(select min(acquired_at) from documents d where d.v=s.v and d.source=s.id) earliest from sources s join publication using(v)"
    )
    out["documents"] = query(
        "select id,asset,category,source,acquired_at from documents join publication using(v)"
    )
    out["assets"] = query(
        "select id,path,delivery,pages,size,mime from assets join publication using(v)"
    )
    for a in out["assets"]:
        p = Path(os.environ.get("ASSET_ROOT",Path(os.environ["M"]) / "data/attachments")) / a["path"]
        if not p.resolve().is_relative_to(p.parent.parent.resolve()) or not re.fullmatch(r"[0-9a-f]{2}/[0-9a-f]{64}\.[a-zA-Z0-9]+", a["path"]):
            raise ValueError("Unexpected asset path")
        a["matches"] = (
            p.is_file()
            and p.stat().st_size == a["size"]
            and hashlib.file_digest(p.open("rb"), "sha256").hexdigest() == a["id"]
        )
    prompts = query(
        "select p.*,c.body,a.delivery,a.pages from prompts p join publication using(v) join canonical c on c.v=p.v and c.id=p.canonical_id left join assets a on a.id=p.asset and a.v=p.v"
    )
    out["prompts"] = {}
    for area in sorted(hist(prompts, "area")):
        rows = [r for r in prompts if r["area"] == area]
        for r in rows:
            if area == "General Training Writing Task 1":
                r["register"] = (
                    "informal candidate"
                    if re.search(r"friend|cousin", r["body"], re.IGNORECASE)
                    else "formal candidate"
                    if re.search("company|manager|council", r["body"], re.IGNORECASE)
                    else "review"
                )
        out["prompts"][area] = {
            "count": len(rows),
            "ready": sum(r["ready"] for r in rows),
            "canonical": len(hist(rows, "canonical_id")),
            "sources": hist(rows, "source"),
            "topics": collections.Counter(t for r in rows for t in r["themes"]),
            "types": hist(rows, "types"),
            "visuals": hist(rows, "visual"),
            "register": hist(rows, "register"),
            "near": near(rows),
            "questionCount": sum(len(r["questions"]) for r in rows),
            "cueCount": sum(bool(r["cue"]) for r in rows),
        }
    out["visuals"] = [
        {
            k: r[k]
            for k in ("id", "asset", "source", "visual", "page", "ready", "delivery")
        }
        for r in prompts
        if r["area"] == "Academic Writing Task 1"
    ]
    for name, sql in {
        "groups": """select s.area,s.id,s.source,s.test_id,s.page,s.end_page,s.asset,s.audio,s.transcript is not null transcript,s.passage is not null passage,b.id as gid,b.kind,b.first,b.last,b.ready,length(b.instructions_and_items) chars,array_agg(i.number order by i.number) numbers,count(nullif(trim(i.answer),'')) keys from sections s join publication using(v) join blocks b on b.section_id=s.id and b.v=s.v left join items i on i.group_id=b.id and i.v=b.v group by s.v,s.id,b.v,b.id""",
        "papers": "select id,name,area,complete from papers join publication using(v)",
        "lexical": "select level,status,count(*) n,count(*) filter(where pronunciation) spoken,count(*) filter(where has_example) examples,count(distinct base_word) bases,count(nullif(guideword,'')) guides,count(*)filter(where word like '% %') multi,count(*)filter(where cardinality(topics)>0) tagged,count(part_of_speech) pos from vocabulary join publication using(v) group by 1,2",
        "scripts": "select score,source,count(*) n,count(answer) digitized,count(question_id) linked,count(comments) commented,count(criteria_scores) criteria from scripts join publication using(v) group by 1,2",
        "books": """select book,asset,published,metadata->>'category' category,metadata->'duration' duration,metadata->'pages' pages,metadata->'units' units,metadata->'audio' audio from wb_resources""",
        "pages": """select book,p.asset,page,length(body) chars, array(select distinct lower(x[1]) from regexp_matches(body,'\\m(reading|listening|writing|speaking|grammar|vocabulary|pronunciation|review|test)\\M','gi')x) mentions from wb_pages p join wb_resources r using(v,asset) where published""",
        "curriculum": "select id,version,published,jsonb_array_length(body->'units') units from wb_courses",
        "senses": "select count(*) n,count(distinct id) ids from senses join publication using(v)",
        "rubrics": "select task,verification,count(*) n from rubric_descriptors group by 1,2",
        "retrieval": """select kind,permission,local_only,count(*) n,count(distinct checksum) distinct_content,count(*)filter(where exists(select from knowledge_embeddings e where e.chunk_id=k.id)) embedded,count(*)filter(where v!=(select v from publication)) other_version from knowledge_chunks k group by 1,2,3""",
    }.items():
        out[name] = query(sql)
    for g in out["groups"]:
        g["positionsValid"] = g["numbers"] == list(
            range(g["first"], g["last"] + 1)
        ) and g["keys"] == len(g["numbers"])
    Path(sys.argv[2]).write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    run()
