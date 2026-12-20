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
