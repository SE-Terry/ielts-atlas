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


def paths(k):
    if k == K:
        return JL, CSV, MD, META
    folder = Path("data/blacktim") / (
        "writing/general-training"
        if k == "general-training"
        else "speaking"
        if k == "speaking"
        else "vocabulary/" + k
    )
    stem = "entries" if len(k) == 2 else "questions"
    return (
        folder / (stem + ".jsonl"),
        folder / (stem + ".csv"),
        PROC / "knowledge-base" / (k + ".md"),
        PROC / (k + ".json"),
    )


def table(k):
    return (
        "vocabulary_entries"
        if len(k) == 2
        else "speaking_questions"
        if k == "speaking"
        else "writing_questions"
    )


def normalize_one(K):
    JL, _, _, META = paths(K)
    rows, stats = read_browser(K)
    exported(K, rows, stats)
    JL.parent.mkdir(parents=True, exist_ok=True)
    dump(Path("data/sources.json"), cfg)
    tmp = JL.with_suffix(".tmp")
    with tmp.open("w") as f:
        for row, _ in rows.values():
            print(row.model_dump_json(), file=f)
    tmp.replace(JL)
    dump(META, {"stats": stats, "refs": {key: refs for key, (_, refs) in rows.items()}})
    return len(rows)


def normalize():
    return sum(
        normalize_one(k)
        for k in cfg["blacktim"]
        if k == K
        or Path("data/raw/blacktim", k).exists()
        or Path("data/raw/notion-exports", k).exists()
    )


def records(k=K):
    JL = paths(k)[0]
    return [json.loads(line) for line in JL.read_text().splitlines()]


def flat(row):
    return {
        k: json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
        for k, v in row.items()
    }


def export():
    tmp = DB.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    con.executescript("""
 PRAGMA foreign_keys=ON;
 CREATE TABLE sources(id TEXT PRIMARY KEY,url TEXT UNIQUE,metadata TEXT);
 CREATE TABLE acquisition_runs(id TEXT PRIMARY KEY,source TEXT REFERENCES sources,method TEXT,acquired_at TEXT);
 CREATE TABLE writing_questions(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,source_record_id TEXT,question TEXT NOT NULL,module TEXT,task INTEGER,record_json TEXT NOT NULL, UNIQUE(dataset,source_record_id));
 CREATE INDEX questions ON writing_questions(question);
 CREATE TABLE identities(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,source_record_id TEXT, UNIQUE(dataset,source_record_id));
 CREATE TABLE speaking_questions(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,record_json TEXT);
 CREATE TABLE vocabulary_entries(id TEXT PRIMARY KEY,dataset TEXT REFERENCES sources,record_json TEXT);
 CREATE INDEX parts ON speaking_questions(json_extract(record_json,'$.part'));
 CREATE INDEX words ON vocabulary_entries(json_extract(record_json,'$.word'));
 CREATE TABLE attachments(record_id TEXT REFERENCES identities,path TEXT,sha256 TEXT,PRIMARY KEY(record_id,path));
 CREATE TABLE record_provenance(record_id TEXT REFERENCES identities,run_id TEXT REFERENCES acquisition_runs,location TEXT,PRIMARY KEY(record_id,location));
 """)
    for k in cfg["blacktim"]:
        if paths(k)[0].exists():
            export_one(con, k)
    if (PROC / "atlas" / "documents.jsonl").exists():
        from ielts_kb.storage.atlas import populate

        populate(con)
    con.commit()
    con.close()
    tmp.replace(DB)


def model(k):
    from ielts_kb.schemas import Speaking, Vocabulary, Writing

    return Vocabulary if len(k) == 2 else Speaking if k == "speaking" else Writing


def markdown(r):
    if "word" in r:
        return (
            "## "
            + r["word"]
            + "\n\n"
            + " · ".join(
                filter(
                    None,
                    [r["guideword"], r["part_of_speech"], r["base_word"], *r["topics"]],
                )
            )
            + "\n\n"
            + "\n".join(r["definitions"] + r["examples"])
        )
    if "part" in r:
        return f"## Part {r['part']} · {r['topic'] or 'Question'}\n\n" + r["question"]
    label = (
        "Task " + str(r["task"])
        if r["module"] == "general-training"
        else (" · ".join(r["themes"]) or "Question")
    )
    return "## " + label + "\n\n" + r["question"]


def partitions(dataset, rows):
    if dataset not in {"general-training", "speaking"}:
        return
    field = "part" if dataset == "speaking" else "task"
    jl = paths(dataset)[0]
    for i in range(1, 4 if field == "part" else 3):
        folder = jl.parent / f"{field}{i}"
        yield folder, [r for r in rows if r[field] == i]


def write_partitions(k, rows):
    for folder, items in partitions(k, rows):
        folder.mkdir(parents=True, exist_ok=True)
        with (
            (folder / "questions.jsonl").open("w") as out,
            (folder / "questions.csv").open(
                "w", encoding="utf-8-sig", newline=""
            ) as csvfile,
        ):
            writer = csv.DictWriter(csvfile, fieldnames=list(model(k).model_fields))
            writer.writeheader()
            for r in items:
                print(
                    json.dumps(r, ensure_ascii=False, separators=(",", ":")), file=out
                )
                writer.writerow(flat(r))
        with (PROC / "knowledge-base" / f"{k}-{folder.name}.md").open("w") as md:
            print(f"# {k} {folder.name}\n", file=md)
            for r in sorted(items, key=lambda x: x.get("topic") or ""):
                print(
                    markdown(r)
                    + "\n\n"
                    + "\n\n".join(r["body"])
                    + "\n\n[Source]("
                    + r["source_url"]
                    + ")\n",
                    file=md,
                )


def export_one(con, K):
    _JL, CSV, MD, META = paths(K)
    rows = records(K)
    write_partitions(K, rows)
    meta = json.loads(META.read_text())
    MD.parent.mkdir(parents=True, exist_ok=True)
    with CSV.open("w", encoding="utf-8-sig", newline="") as f, MD.open("w") as m:
        w = csv.DictWriter(f, fieldnames=list(model(K).model_fields))
        w.writeheader()
        title = "Academic Writing Task 2" if K.startswith("academic") else K.upper()
        print("# " + title + "\n", file=m)
        for r in rows:
            w.writerow(flat(r))
            print(
                markdown(r)
                + "\n\n"
                + "\n\n".join(r["body"])
                + "\n\n[Source]("
                + r["source_url"]
                + ")\n",
                file=m,
            )
    con.execute(
        "insert into sources values(?,?,?)",
        (
            K,
            cfg["blacktim"][K],
            json.dumps(
                {k: v for k, v in cfg.items() if k not in {"expansion", "research"}}
            ),
        ),
    )
    for r in rows:
        con.execute(
            "insert into identities values(?,?,?)", (r["id"], K, r["source_record_id"])
        )
        payload = json.dumps(r, ensure_ascii=False)
        if "task" in r:
            con.execute(
                "insert into writing_questions values(?,?,?,?,?,?,?)",
                (
                    r["id"],
                    K,
                    r["source_record_id"],
                    r["question"],
                    r["module"],
                    r["task"],
                    payload,
                ),
            )
        else:
            con.execute(f"insert into {table(K)} values(?,?,?)", (r["id"], K, payload))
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
