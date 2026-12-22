import gzip
import io
from pathlib import Path
from zipfile import ZipFile

from pypdf import PdfWriter

from ielts_kb.acquisition.textbook_folder import scan_folder
from ielts_kb.acquisition.textbooks import catalog


def document():
    pdf = PdfWriter()
    pdf.add_blank_page(120, 300)
    stream = io.BytesIO()
    pdf.write(stream)
    return stream.getvalue()


def test_folder(tmp_path):
    source = tmp_path / "Mindset for IELTS Level 2"
    source.mkdir()
    root = tmp_path / "private"
    f = source / "student book.pdf"
    f.write_bytes(document())
    (source / "tài liệu.pdf").write_bytes(f.read_bytes())
    (source / "link.pdf").symlink_to(f)
    (source / "damaged.pdf").write_text("not a pdf")
    (source / "unknown.bin").write_bytes(b"unknown")
    before = scan_folder(root, source, catalog(), True)
    assert not root.exists() and len(before) == 5
    first = scan_folder(root, source, catalog(), False)
    assert first == scan_folder(root, source, catalog(), False)
    assert sum(bool(r.get("duplicateOf")) for r in first) == 1
    assert sum(r["validated"] for r in first) == 2
    row = next(x for x in first if x["originalName"] == f.name)
    assert row["bookId"] == "mindset-2" and row["pageCount"] == 1
    obj = Path(row["path"])
    assert not obj.samefile(f)
    f.write_bytes(b"changed")
    assert obj.read_bytes().startswith(b"%PDF")
    assert all(x["status"] != "FAMILY_LIBRARY" for x in first)


def test_archive_folder(tmp_path):
    source = tmp_path / "Complete IELTS Bands 4-5"
    source.mkdir()
    inner = io.BytesIO()
    with ZipFile(inner, "w") as z:
        z.writestr("workbook.pdf", document())
    with ZipFile(source / "safe.zip", "w") as z:
        z.writestr("inner.zip", inner.getvalue())
    with ZipFile(source / "escape.zip", "w") as z:
        z.writestr("../outside.pdf", document())
    with gzip.open(source / "student book.pdf.gz", "wb") as f:
        f.write(document())
    rows = scan_folder(tmp_path / "store", source, catalog(), False)
    assert len([x for x in rows if x.get("pageCount") == 1]) == 2
    assert not (tmp_path / "outside.pdf").exists()
    assert not next(r for r in rows if r["originalName"] == "escape.zip")["validated"]


def test_admin_dry_run_validates_and_separate_store_preserves_library(tmp_path):
    source = tmp_path / "files"
    source.mkdir()
    root = tmp_path / "private"
    (source / "sample.pdf").write_bytes(document())
    (source / "broken.pdf").write_bytes(b"%PDF-1.4")
    scratch = tmp_path / "scratch"
    scratch.mkdir()
    job = "a" * 32
    preview = scan_folder(root, source, catalog(), True, intake_id=job, scratch=scratch)
    assert not root.exists()
    assert [r["originalName"] for r in preview if r["validated"]] == ["sample.pdf"]
    root.mkdir(mode=0o700)
    manifests = root / "manifests"
    manifests.mkdir()
    baseline = manifests / "folder-intake.json"
    baseline.write_text("[]")
    scan_folder(root, source, catalog(), False, intake_id=job)
    assert baseline.read_text() == "[]"
    assert (manifests / f"admin-{job}.json").is_file()


def test_instruction_review_requires_matching_page_and_exact_block():
    import hashlib

    import pytest

    from ielts_kb.acquisition.textbooks import Entry, record

    text = "Answers in questions 6 to 10"
    item = Entry.model_validate({
        "id": "lesson", "title": "Lesson", "source": "local.pdf", "sha256": "b" * 64,
        "isbn": None, "bookId": "test", "category": "student-book", "reviewer": "operator",
        "rightsEvidence": "Synthetic exercise", "rightsReviewed": True,
        "studentMaterialOnly": True, "allowExtraction": True, "allowDisplay": True,
        "contentReviewed": True, "displayPages": [1],
        "instructionReviews": {"1": [hashlib.sha256(text.encode()).hexdigest()]},
    })
    for wrong in ["Answers", "Answer key", "Answers and scripts"]:
        page = {"page": 1, "ocrRequired": False, "blocks": [{"kind": "restricted", "text": wrong}]}
        with pytest.raises(ValueError, match="restricted"):
            record(Path("."), item, Path("unused"), {"pageCount": 1, "pages": [page]})
