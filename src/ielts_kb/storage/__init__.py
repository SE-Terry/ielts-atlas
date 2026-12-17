import csv
import json
import sqlite3
from pathlib import Path

from ielts_kb.acquisition.archives import exported
from ielts_kb.acquisition.browser import cfg
from ielts_kb.normalization import read_browser, stamp

K = "academic-writing-task2"
OUT = Path("data/blacktim/writing/academic/task2")
PROC = Path("data/processed")
DB = PROC / "ielts.sqlite"
MD = PROC / "knowledge-base/academic-writing-task2.md"
JL = OUT / "questions.jsonl"
CSV = OUT / "questions.csv"
META = PROC / "snapshot.json"


def dump(f, obj):
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(f)


def normalize():
    rows, stats = read_browser(K)
    exported(K, rows, stats)
    OUT.mkdir(parents=True, exist_ok=True)
    dump(Path("data/sources.json"), cfg)
    tmp = JL.with_suffix(".tmp")
    with tmp.open("w") as f:
        for row, _ in rows.values():
            print(row.model_dump_json(), file=f)
    tmp.replace(JL)
    dump(META, {"stats": stats, "refs": {key: refs for key, (_, refs) in rows.items()}})
    return len(rows)


def records():
    return [json.loads(line) for line in JL.read_text().splitlines()]


def flat(row):
    return {
        k: json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
        for k, v in row.items()
    }


def export():
    from ielts_kb.schemas import Writing

    rows = records()
    meta = json.loads(META.read_text())
    MD.parent.mkdir(parents=True, exist_ok=True)
    with CSV.open("w", encoding="utf-8-sig", newline="") as f, MD.open("w") as m:
        w = csv.DictWriter(f, fieldnames=list(Writing.model_fields))
        w.writeheader()
        print("# Academic Writing Task 2\n", file=m)
        for r in rows:
            w.writerow(flat(r))
            print(
                "## "
                + (" · ".join(r["themes"]) or "Question")
                + "\n\n"
                + r["question"]
                + "\n\n"
                + "\n\n".join(r["body"])
                + "\n\n[Source]("
                + r["source_url"]
                + ")\n",
                file=m,
            )
    tmp = DB.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    con.executescript("""
 PRAGMA foreign_keys=ON;
 CREATE TABLE sources(id TEXT PRIMARY KEY,url TEXT UNIQUE,metadata TEXT);
 CREATE TABLE acquisition_runs(id TEXT PRIMARY KEY,source TEXT REFERENCES sources,method TEXT,acquired_at TEXT);
 CREATE TABLE writing_questions(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,source_record_id TEXT,question TEXT NOT NULL,module TEXT,task INTEGER,record_json TEXT NOT NULL, UNIQUE(dataset,source_record_id));
 CREATE INDEX questions ON writing_questions(question);
 CREATE TABLE speaking_questions(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,record_json TEXT);
 CREATE TABLE vocabulary_entries(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,record_json TEXT);
 CREATE TABLE attachments(record_id TEXT REFERENCES writing_questions,path TEXT,sha256 TEXT,PRIMARY KEY(record_id,path));
 CREATE TABLE record_provenance(record_id TEXT REFERENCES writing_questions,run_id TEXT REFERENCES acquisition_runs,location TEXT,PRIMARY KEY(record_id,location));
 """)
    con.execute(
        "insert into sources values(?,?,?)", (K, cfg["blacktim"][K], json.dumps(cfg))
    )
    for r in rows:
        con.execute(
            "insert into writing_questions values(?,?,?,?,?,?,?)",
            (
                r["id"],
                K,
                r["source_record_id"],
                r["question"],
                r["module"],
                r["task"],
                json.dumps(r, ensure_ascii=False),
            ),
        )
        for ref in meta["refs"][r["id"]]:
            path = ref.split("#")[0]
            con.execute(
                "insert or ignore into acquisition_runs values(?,?,?,?)",
                (path, K, "export" if "#" in ref else "Playwright", stamp(Path(path))),
            )
            con.execute(
                "insert or ignore into record_provenance values(?,?,?)",
                (r["id"], path, ref),
            )
        for path in r["attachments"]:
            con.execute(
                "insert or ignore into attachments values(?,?,?)",
                (r["id"], path, Path(path).name[-64:]),
            )
    con.commit()
    con.close()
    tmp.replace(DB)
