import gzip
import json
import sqlite3
from pathlib import Path

import pytest

from ielts_kb.acquisition import resources
from ielts_kb.normalization import lexicon
from ielts_kb.normalization.catalog import canonical
from ielts_kb.normalization.exams import numbered, read_key
from ielts_kb.storage.atlas import populate


def test_numbered_keys():
    assert read_key(
        [
            "1   December 8 /  8th    19   True    37    NOT GIVEN\n11   resigned       29   10 or Ten"
        ]
    ) == {
        1: "December 8 /  8th",
        19: "True",
        37: "NOT GIVEN",
        11: "resigned",
        29: "10 or Ten",
    }
    key = numbered("1 & 2 in either order\n A\n B\n3   C\nPage 2 of 3")
    assert key[1] == key[2] and key[3] == "C"


def test_visual_identity():
    assert canonical("A  question") == canonical("A\nquestion")
    assert canonical("Compare these", ("chart", 1)) != canonical(
        "Compare these", ("chart", 2)
    )


def test_local_private_default_and_change(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    p = Path("Legacy MsG/new.txt")
    p.parent.mkdir()
    p.write_text("sample")
    resources.acquire("legacy-msg")
    first = resources.manifest("legacy-msg")[str(p)]
    assert first["private"] and Path(first["path"]).read_text() == "sample"
    p.write_text("edited")
    resources.acquire("legacy-msg")
    assert Path(first["path"]).read_text() == "sample"
    assert resources.manifest("legacy-msg")[str(p)]["sha256"] != first["sha256"]


def test_no_network_on_cache_hit(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    calls = []
    monkeypatch.setattr(
        resources, "download", lambda c, url: calls.append(url) or b"cached"
    )
    resources.acquire("oewn")
    resources.acquire("oewn")
    assert len(calls) == 1


def test_ambiguous_senses(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    data = b"""<LexicalResource><Lexicon><LexicalEntry id="one"><Lemma writtenForm="sample" partOfSpeech="n"/><Sense synset="A"/><Sense synset="B"/></LexicalEntry><Synset id="A"><Definition>test</Definition></Synset><Synset id="B"><Definition>other</Definition></Synset></Lexicon></LexicalResource>"""
    Path("sample.gz").write_bytes(gzip.compress(data))
    monkeypatch.setattr(
        lexicon, "manifest", lambda k: {"2026": {"path": "sample.gz", "sha256": "x"}}
    )
    monkeypatch.setattr(lexicon, "LEVELS", ["b1"])
    monkeypatch.setattr(
        lexicon,
        "records",
        lambda k: [
            {
                "word": "sample",
                "id": "xx",
                "part_of_speech": "noun",
                "guideword": "TEST",
                "cefr_level": "B1",
            }
        ],
    )
    lexicon.enrich()
    match = json.loads((lexicon.LEX / "matches.jsonl").read_text())
    assert match["status"] == "probable_match" and match["sense_id"] is None


def test_relational_integrity(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    db = sqlite3.connect(":memory:")
    db.executescript(
        "pragma foreign_keys=on; create table sources(id text primary key,url text,metadata text);create table vocabulary_entries(id text primary key);"
    )
    populate(db)
    with pytest.raises(sqlite3.IntegrityError):
        db.execute("insert into items values('a','missing',1,'x','{}')")
