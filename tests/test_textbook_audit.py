import hashlib
import runpy
from pathlib import Path

from pypdf import PdfWriter


def test_local_audit_is_read_only_and_retains_alias_evidence(tmp_path):
    scan = runpy.run_path("scripts/textbook-local-audit.py")["scan"]
    root = tmp_path / "intake"
    root.mkdir()
    outside = tmp_path / "outside.pdf"
    writer = PdfWriter()
    writer.add_blank_page(100, 100)
    writer.write(outside)
    (root / "link.pdf").symlink_to(outside)
    original = outside.read_bytes()
    for name in ["a.pdf", "Mindset_for_IELTS-978-1-009-28029-7.pdf"]:
        (root / name).write_bytes(original)
    (root / "bad.zip").write_bytes(b"invalid")
    prior = {"sha256": hashlib.sha256(original).hexdigest()}
    isbn = "9781009280297"
    rows = scan([root], [{"isbn": isbn, "previewIsbn": isbn}], prior)["files"]
    assert len(rows) == 3
    match, plain, invalid = sorted(rows, key=lambda x: x["name"])
    assert match["seriesHit"] and match["isbnHits"] == [isbn]
    assert not plain["seriesHit"] and not plain["isbnHits"]
    assert plain["priorMatch"] and match["priorMatch"]
    assert invalid["review"] == "BadZipFile"
    assert Path(root, "a.pdf").read_bytes() == original
