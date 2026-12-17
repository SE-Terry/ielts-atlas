import json

from ielts_kb.acquisition.resources import SOURCES
from ielts_kb.normalization.catalog import CAT, TABLES
from ielts_kb.normalization.lexicon import LEX

# JSONL is authoritative. Relational keys stay queryable without unpacking payloads.
COLUMNS = {
    "assets": "path TEXT UNIQUE,size INTEGER",
    "documents": "source TEXT REFERENCES sources,asset TEXT REFERENCES assets,origin TEXT",
    "canonical_questions": "text TEXT",
    "prompts": "source TEXT REFERENCES sources,canonical_id TEXT REFERENCES canonical_questions,area TEXT,asset TEXT REFERENCES assets,audio TEXT REFERENCES assets,ready INTEGER",
    "scripts": "question_id TEXT REFERENCES prompts,asset TEXT REFERENCES assets,score REAL",
    "tests": "asset TEXT REFERENCES assets,complete INTEGER",
    "sections": "test_id TEXT REFERENCES tests,asset TEXT REFERENCES assets,audio TEXT REFERENCES assets,key_asset TEXT REFERENCES assets",
    "groups": "section_id TEXT REFERENCES sections,ready INTEGER",
    "items": "group_id TEXT REFERENCES groups,number INTEGER,answer TEXT",
    "assessment": "asset TEXT REFERENCES assets,topic TEXT",
    "phrases": "asset TEXT REFERENCES assets,phrase TEXT",
    "senses": "asset TEXT REFERENCES assets",
    "lexemes": "lemma TEXT,pos TEXT",
    "matches": "status TEXT,sense_id TEXT REFERENCES senses",
}


def path(name):
    return (CAT if name in TABLES or name == "canonical_questions" else LEX) / (
        name + ".jsonl"
    )


def rows(name):
    f = path(name)
    if f.exists():
        with f.open() as stream:
            for line in stream:
                yield json.loads(line)


def populate(con):
    for k, s in SOURCES.items():
        con.execute(
            "insert into sources values(?,?,?)", (k, s["location"], json.dumps(s))
        )
    for name, cols in COLUMNS.items():
        ref = " REFERENCES vocabulary_entries" if name == "matches" else ""
        con.execute(
            f'CREATE TABLE "{name}"(id TEXT PRIMARY KEY{ref},{cols},record_json TEXT NOT NULL)'
        )
        fields = ["id"] + [c.split()[0] for c in cols.split(",")]
        bind = ",".join(["?"] * (len(fields) + 1))
        con.executemany(
            f'insert into "{name}" values({bind})',
            (
                [r[key] for key in fields] + [json.dumps(r, ensure_ascii=False)]
                for r in rows(name)
            ),
        )
    con.executescript("""
 CREATE INDEX by_question ON prompts(canonical_id);
 CREATE INDEX by_area ON prompts(area);
 CREATE INDEX by_lemma ON lexemes(lemma);
 CREATE TABLE candidates(entry_id TEXT REFERENCES matches,sense_id TEXT REFERENCES senses,PRIMARY KEY(entry_id,sense_id));
 CREATE TABLE lexical_senses(lexeme_id TEXT REFERENCES lexemes,sense_id TEXT REFERENCES senses,PRIMARY KEY(lexeme_id,sense_id));
 CREATE TABLE entry_lexemes(entry_id TEXT REFERENCES matches,lexeme_id TEXT REFERENCES lexemes,PRIMARY KEY(entry_id,lexeme_id));
 CREATE UNIQUE INDEX numbering ON items(group_id,number);
 """)
    for table, source, key in [
        ("candidates", "matches", "candidate_ids"),
        ("lexical_senses", "lexemes", "senses"),
        ("entry_lexemes", "matches", "lexeme_ids"),
    ]:
        con.executemany(
            f"insert into {table} values(?,?)",
            ((r["id"], v) for r in rows(source) for v in r[key]),
        )
