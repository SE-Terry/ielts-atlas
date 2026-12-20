import hashlib
import json
import wave

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from ielts_kb.acquisition import textbooks as tb


@pytest.fixture
def sample(tmp_path):
    inbox = tmp_path / "inbox"
    inbox.mkdir()
    path = inbox / "sample.pdf"
    writer = PdfWriter()
    page = writer.add_blank_page(600, 800)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    stream = DecodedStreamObject()
    stream.set_data(
        b"BT /F1 10 Tf 40 700 Td (Choose a time for the trip to the beach.) Tj 300 0 Td (What is your second choice?) Tj ET"
    )
    page[NameObject("/Contents")] = writer._add_object(stream)
    writer.add_blank_page(600, 800)
    writer.write(path)
    return {
        "id": "demo",
        "bookId": "mindset-1",
        "isbn": "9781009280297",
        "source": path.name,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "category": "student-book",
        "rightsReviewed": True,
        "reviewer": "test",
        "studentMaterialOnly": True,
        "rightsEvidence": "synthetic test",
        "allowExtraction": True,
        "title": "Demo",
    }


def write(root, *entries):
    (root / "manifest.json").write_text(json.dumps(entries))


def staged(root):
    return json.loads((root / "staging.json").read_text())


def test_layout_and_cache(tmp_path, sample):
    write(tmp_path, sample)
    tb.rebuild(tmp_path)
    (row,) = staged(tmp_path)
    assert not row["eligible"] and row["reviewRequired"]
    data = tmp_path / "extracted/demo.json"
    page, scan = json.loads(data.read_text())["pages"]
    assert scan["ocrRequired"]
    assert [b["kind"] for b in page["blocks"]] == ["instruction", "question"]
    assert [b["column"] for b in page["blocks"]] == ["left", "right"]
    assert page["blocks"][0]["bbox"][0] == 40
    (tmp_path / "inbox/sample.pdf").unlink()
    sample.update(contentReviewed=True, allowDisplay=True, displayPages=[1])
    write(tmp_path, sample, dict(sample, id="copy"))
    tb.rebuild(tmp_path)
    assert all(row["eligible"] for row in staged(tmp_path))
    assert len(list((tmp_path / "objects").iterdir())) == 1
    data.write_text("{}")
    with pytest.raises(ValueError, match="Stale"):
        tb.validate(tmp_path)
    sample.update(displayPages=[2])
    write(tmp_path, sample)
    with pytest.raises(ValueError, match="Sparse"):
        tb.extract(tmp_path)
    assert staged(tmp_path) == []


@pytest.mark.parametrize(
    "change",
    [
        {"category": "teacher"},
        {"title": "Answer Key"},
        {"source": "../sample.pdf"},
        {"source": "https://example.sharepoint.com/books.pdf", "allowDownload": True},
        {"allowExtraction": False},
        {"rightsReviewed": "true"},
        {"studentMaterialOnly": False},
        {"rightsEvidence": " "},
        {"isbn": "0000000000000"},
        {"sha256": "0" * 64},
    ],
)
def test_blocked(tmp_path, sample, change):
    write(tmp_path, sample | change)
    with pytest.raises(ValueError):
        tb.acquire(tmp_path, online=True)
    assert not list((tmp_path / "objects").glob("*"))


def test_remote_opt_in(tmp_path, sample):
    sample.update(source="https://assets.cambridge.org/example.pdf", allowDownload=True)
    write(tmp_path, sample)
    with pytest.raises(ValueError, match="online"):
        tb.acquire(tmp_path)


def test_audio(tmp_path, sample):
    path = tmp_path / "inbox/test.wav"
    with wave.open(str(path), "wb") as audio:
        audio.setparams((1, 2, 8000, 0, "NONE", ""))
        audio.writeframes(bytes(16000))
    sample.update(
        source=path.name,
        sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        category="audio",
        track="2",
        contentReviewed=True,
        allowDisplay=True,
    )
    write(tmp_path, sample)
    tb.rebuild(tmp_path)
    assert not staged(tmp_path)[0]["eligible"]
    sample.update(unit="1", transcript="Test", transcriptApproved=True)
    write(tmp_path, sample)
    tb.rebuild(tmp_path)
    (row,) = staged(tmp_path)
    assert row["eligible"] and row["transcript"] == "Test"
    assert json.loads((tmp_path / "extracted/demo.json").read_text())["duration"] == 1
    (tmp_path / "objects" / sample["sha256"]).write_bytes(b"changed")
    with pytest.raises(ValueError, match="SHA-256"):
        tb.validate(tmp_path)


def test_incremental_rebuild_rechecks_permission(tmp_path, sample, monkeypatch):
    write(
        tmp_path,
        sample | {"allowDisplay": True, "contentReviewed": True, "displayPages": [1]},
    )
    tb.rebuild(tmp_path)
    assert staged(tmp_path)[0]["eligible"]
    monkeypatch.setattr(
        tb.media, "pdf_pages", lambda *_: pytest.fail("unnecessary extraction")
    )
    write(tmp_path, sample)
    tb.rebuild(tmp_path)
    assert not staged(tmp_path)[0]["eligible"]
    info = json.loads((tmp_path / "extracted/demo.json").read_text())
    block = info["pages"][0]["blocks"][0]
    assert not block["displayEligible"] and block["sourceHash"] == sample["sha256"]


def test_failed_download_does_not_leave_bytes(tmp_path, sample, monkeypatch):
    write(
        tmp_path,
        sample
        | {"source": "https://www.cambridge.org/demo.pdf", "allowDownload": True},
    )

    def broken(*args, **kwargs):
        raise OSError("interrupted")

    monkeypatch.setattr(tb.httpx, "stream", broken)
    with pytest.raises(OSError):
        tb.rebuild(tmp_path, online=True)
    assert not list((tmp_path / "objects").glob("*"))
    assert staged(tmp_path) == []


def test_public_samples():
    books = tb.catalog()
    assert len(books) == 7
    assert all(
        b["preview"].startswith("https://assets.cambridge.org/")
        and b["previewIsbn"] in b["preview"]
        for b in books.values()
    )


def test_storage_without_extraction(tmp_path, sample, monkeypatch):
    write(tmp_path, sample | {"storageOnly": True, "allowExtraction": False})
    monkeypatch.setattr(tb.media, "pdf_pages", lambda *_: pytest.fail("unauthorized"))
    tb.rebuild(tmp_path)
    assert staged(tmp_path)[0]["scope"] == "LOCAL_ONLY"


def test_resumed_remote(tmp_path, sample, monkeypatch):
    from contextlib import contextmanager

    import httpx

    content = (tmp_path / "inbox/sample.pdf").read_bytes()
    dest = tmp_path / "objects" / sample["sha256"]
    dest.parent.mkdir()
    dest.with_suffix(".part").write_bytes(content[:12])

    @contextmanager
    def mock(method, url, headers, **kwargs):
        assert headers["Range"] == "bytes=12-"
        yield httpx.Response(
            206,
            headers={"Content-Range": f"bytes 12-{len(content) - 1}/{len(content)}"},
            content=content[12:],
            request=httpx.Request(method, url),
        )

    monkeypatch.setattr(tb.httpx, "stream", mock)
    write(
        tmp_path,
        sample
        | {"source": "https://www.cambridge.org/demo.pdf", "allowDownload": True},
    )
    tb.acquire(tmp_path, online=True)
    assert dest.read_bytes() == content
    tb.acquire(tmp_path, online=False)


def test_partial_acquisition(tmp_path, sample):
    write(
        tmp_path,
        sample | {"id": "missing", "source": "other.pdf", "sha256": "1" * 64},
        sample,
    )
    with pytest.raises(ValueError):
        tb.acquire(tmp_path)
    assert (tmp_path / "objects" / sample["sha256"]).is_file()
    assert json.loads((tmp_path / "failures.json").read_text())[0]["id"] == "missing"


def test_import_zip_pdf_and_bad_files(tmp_path, sample):
    from zipfile import ZipFile

    from ielts_kb.acquisition.textbook_import import scan

    folder = tmp_path / "import" / "Mindset for IELTS Level 1"
    folder.mkdir(parents=True)
    pdf = folder / "Student's Book.pdf"
    pdf.write_bytes((tmp_path / "inbox/sample.pdf").read_bytes())
    (folder / "broken.pdf").write_text("<html>Error</html>")
    (folder / "truncated.pdf").write_bytes(pdf.read_bytes()[:-50])
    (folder / "invalid.mp3").write_bytes(b"html")
    with wave.open(str(folder / "a.wav"), "wb") as f:
        f.setparams((1, 2, 8000, 0, "NONE", ""))
        f.writeframes(bytes(16000))
    with ZipFile(folder / "pack.zip", "w") as z:
        z.write(folder / "a.wav", "Unit A/clip.wav")
    with ZipFile(folder / "unsafe.zip", "w") as z:
        z.writestr("../outside.wav", b"bad")
    rows = scan(tmp_path, tb.catalog())
    assert scan(tmp_path, tb.catalog()) == rows
    assert sum(bool(r["validated"]) for r in rows) == 4
    assert sum(bool(r.get("duplicate")) for r in rows) == 1
    assert not (tmp_path / "outside.wav").exists()
    assert (tmp_path / "objects" / sample["sha256"]).samefile(pdf)
    assert next(r for r in rows if r.get("pageCount"))["bookId"] == "mindset-1"
    assert all(r["status"] != "FAMILY_LIBRARY" for r in rows)
    assert not (tmp_path / "staging.json").exists()


@pytest.mark.parametrize("ext", ["mp3", "m4a", "aac"])
def test_volume_only_audio_and_native_formats(tmp_path, sample, ext):
    import subprocess

    f = tmp_path / "inbox" / ("clip." + ext)
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=1",
            str(f),
        ],
        check=True,
    )
    entry = sample | {
        "source": f.name,
        "sha256": hashlib.sha256(f.read_bytes()).hexdigest(),
        "category": "audio",
        "volumeAudio": True,
        "contentReviewed": True,
        "allowDisplay": True,
    }
    write(tmp_path, entry)
    tb.rebuild(tmp_path)
    row = staged(tmp_path)[0]
    assert row["scope"] == "FAMILY_LIBRARY" and not row.get("track")
    assert (
        row["mime"]
        == {"mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac"}[ext]
    )
    assert (
        0.9
        < json.loads((tmp_path / "extracted/demo.json").read_text())["duration"]
        < 1.2
    )
