import zipfile

from ielts_kb.acquisition.archives import ingest
from ielts_kb.storage import CSV, K, export, normalize, records
from ielts_kb.validation import validate


def test_export(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    with zipfile.ZipFile("test.zip", "w") as z:
        z.writestr(
            "Academic.csv",
            'Topic,Theme,Report Date\r\n"Test  α?","A,B","@June 7, 2018"\r\n',
        )
    ingest(tmp_path, K)
    assert normalize() == 1
    export()
    assert records()[0]["themes"] == ["A", "B"]
    assert records()[0]["report_date"] == "2018-06-07"
    assert validate()["status"] == "partial"
    CSV.write_text("broken")
    assert "CSV mismatch" in validate()["issues"]


def test_views_and_integrity(tmp_path, monkeypatch):
    import json
    from pathlib import Path

    from ielts_kb.acquisition.browser import save

    monkeypatch.chdir(tmp_path)
    raw = Path("data/raw/blacktim", K)
    page = {
        "alive": True,
        "parent_id": "table",
        "type": "page",
        "parent_table": "collection",
        "properties": {"title": [["A "], ["question?"]]},
    }
    data = {
        "recordMap": {"block": {"id": {"value": {"value": page}}}},
        "result": {
            "sizeHint": 1,
            "reducerResults": {"group": {"hasMore": False, "blockIds": ["id"]}},
        },
    }
    for v in range(2):
        data["view"] = v
        path = save(raw, "queryCollection", json.dumps(data).encode())
    assert normalize() == 1
    export()
    report = validate()
    assert report["status"] == "complete"
    assert report["repeated_observations"] == 1
    assert records()[0]["question"] == "A question?"
    path.write_bytes(b"broken")
    assert validate()["status"] == "partial"


def test_rich_date():
    from ielts_kb.normalization import rich

    assert (
        rich([["‣", [["d", {"type": "date", "start_date": "2010-01-04"}]]]])
        == "2010-01-04"
    )


def test_grouped_and_vocabulary(tmp_path, monkeypatch):
    import json
    from pathlib import Path

    from ielts_kb.acquisition.browser import save
    from ielts_kb.normalization import read_browser

    monkeypatch.chdir(tmp_path)
    folder = Path("data/raw/blacktim/general-training")

    def page(i):
        return {
            "value": {
                "value": {
                    "type": "page",
                    "parent_id": "db",
                    "parent_table": "collection",
                    "alive": True,
                    "properties": {"title": [["Prompt " + i]], "Task": [[i + ","]]},
                }
            }
        }

    reducer = {"hasMore": False, "blockResults": {}, "aggregationResults": {}}
    for i in ("1", "2"):
        reducer["blockResults"][i] = {"blockIds": [i], "hasMore": False}
        reducer["aggregationResults"][i] = {"aggregationResult": {"value": 1}}
    capture = {
        "result": {"sizeHint": 2, "reducerResults": {"table_groups": reducer}},
        "recordMap": {"block": {i: page(i) for i in ("1", "2")}},
    }
    save(folder, "queryCollection", json.dumps(capture).encode())
    r, s = read_browser("general-training")
    assert s["exhausted"] and [x.task for x, _ in r.values()] == [1, 2]
    with zipfile.ZipFile("v.zip", "w") as z:
        z.writestr(
            "B1.csv",
            "Base Word,Guideword,Part of Speech,Topic,New\nalpha,LETTER,noun,communication,Yes\nalpha,FIRST,adjective,,No\n",
        )
    ingest(Path("v.zip"), "b1")
    normalize()
    export()
    assert len(records("b1")) == 2
    assert records("b1")[0]["is_new"] is True
    assert records("b1")[0]["definitions"] == []
    report = validate()
    by_key = {r["dataset"]: r for r in report["datasets"]}
    assert by_key["b1"]["unique_records"] == 2
    assert by_key["general-training"]["status"] == "complete"


def test_retry_after(tmp_path, monkeypatch):
    from ielts_kb.acquisition import browser

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(browser.time, "time", lambda: 100)
    waits = []
    monkeypatch.setattr(browser.time, "sleep", waits.append)
    browser.log("speaking", status=429, retry_after="120")
    browser.cooldown()
    assert waits == [120]


def test_completed_dataset_does_not_start_browser(monkeypatch):
    from ielts_kb import normalization
    from ielts_kb.acquisition import browser

    monkeypatch.setattr(
        normalization,
        "read_browser",
        lambda key: ({}, {"exhausted": True, "missing_ids": []}),
    )

    def forbidden():
        raise AssertionError("attempted browser access")

    monkeypatch.setattr(browser, "sync_playwright", forbidden)
    browser.collect([K])


def test_vocabulary_export_media(tmp_path, monkeypatch):
    from pathlib import Path

    monkeypatch.chdir(tmp_path)
    folder = Path("exports/c1")
    folder.mkdir(parents=True)
    with zipfile.ZipFile(folder / "c1.zip", "w") as z:
        z.writestr("C1.csv", "Base Word,Guideword,Topic\nexample,TEST,testing\n")
        z.writestr("example.md", "# example\n\n![file](a%20b.txt)")
        z.writestr("a b.txt", "sample")
    ingest(Path("exports"), "c1")
    normalize()
    export()
    row = records("c1")[0]
    assert Path(row["attachments"][0]).read_text() == "sample"
    assert not row["examples"]
    assert row["guideword"] == "TEST"


def test_speaking_rows():
    from ielts_kb.normalization import make

    def row(part, text):
        fields = {
            "Part": str(part),
            "Text": text,
            "Year": "January - April 2022,",
            "Theme": "Testing",
        }
        return make("speaking", fields, fields, "2026-01-01T00:00:00Z")

    q = row(1, "Testing\nQ1: First?Q2: Second?")
    assert q.questions == ["Q1: First?", "Q2: Second?"]
    assert q.years == ["January - April 2022"]
    card = row(2, "Describe a test.\nYou should say:\n• When")
    assert card.cue_card == card.question
    discussion = row(3, "What changed?\nShould tests change")
    assert discussion.follow_up_questions == ["What changed?", "Should tests change"]
