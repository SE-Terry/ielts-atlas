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
