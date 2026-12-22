"""Bounded local OCR review for problematic textbook pages and private script/key verification.

Never modifies original commercial PDFs or staging manifests. Writes derived OCR outputs
exclusively to TEXTBOOK_INTEL_ROOT/extracted/.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

STAGING_ROOT = Path("/mnt/data/ielts-atlas/textbooks/integration")
DERIVED_ROOT = Path(
    os.environ.get("TEXTBOOK_INTEL_ROOT", "/mnt/data/ielts-atlas/phase9-textbook-intelligence")
)
OCR_BIN = "/home/terry/Project/ielts-atlas/.venv/ocr/usr/bin/tesseract"
OCR_LIB = "/home/terry/Project/ielts-atlas/.venv/ocr/usr/lib/x86_64-linux-gnu"
OCR_DATA = "/home/terry/Project/ielts-atlas/.venv/ocr/usr/share/tesseract-ocr/5/tessdata"


def _ocr_env() -> dict[str, str]:
    env = os.environ.copy()
    env["LD_LIBRARY_PATH"] = OCR_LIB + ":" + env.get("LD_LIBRARY_PATH", "")
    env["TESSDATA_PREFIX"] = OCR_DATA
    env["OMP_THREAD_LIMIT"] = "1"
    return env


def ocr_pdf_page(pdf_path: str, page: int, dpi: int = 150) -> dict[str, Any]:
    """Render one PDF page with pdftoppm and OCR locally with bounded single-thread Tesseract."""
    t0 = time.monotonic()
    env = _ocr_env()
    png = subprocess.check_output(
        ["pdftoppm", "-png", "-r", str(dpi), "-singlefile", "-f", str(page), "-l", str(page), pdf_path],
        timeout=30,
    )
    txt = subprocess.check_output(
        [OCR_BIN, "stdin", "stdout", "-l", "eng", "--psm", "3"],
        input=png,
        env=env,
        timeout=60,
    ).decode("utf-8", errors="replace")
    tsv = subprocess.check_output(
        [OCR_BIN, "stdin", "stdout", "-l", "eng", "--psm", "3", "tsv"],
        input=png,
        env=env,
        timeout=60,
    ).decode("utf-8", errors="replace")
    confs = []
    for line in tsv.splitlines()[1:]:
        parts = line.split("\t")
        if len(parts) >= 12 and parts[11].strip():
            try:
                c = float(parts[10])
                if c >= 0:
                    confs.append(c)
            except ValueError:
                pass
    mean_conf = round(sum(confs) / len(confs), 2) if confs else 0.0
    clean = txt.strip()
    return {
        "page": page,
        "chars": len(clean),
        "words": len(clean.split()),
        "meanConfidence": mean_conf,
        "dpi": dpi,
        "elapsedSec": round(time.monotonic() - t0, 2),
        "text": clean,
        "recoverable": len(clean) >= 80 and mean_conf >= 55.0,
    }


def run_bounded_ocr(pdf_path: str, pages: list[int], max_workers: int = 2, dpi: int = 150) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futs = {pool.submit(ocr_pdf_page, pdf_path, p, dpi): p for p in pages}
        for fut in as_completed(futs):
            results.append(fut.result())
    results.sort(key=lambda r: r["page"])
    return results


def main() -> None:
    out_dir = DERIVED_ROOT / "extracted"
    out_dir.mkdir(parents=True, exist_ok=True)
    staging = json.loads((STAGING_ROOT / "staging.json").read_text())

    # 1. Review all 17 problematic display pages in Complete IELTS Bands 6.5-7.5 (pages 133-149)
    c6 = next(r for r in staging if r["bookId"] == "complete-6" and r["category"] == "student-book")
    c6_out = out_dir / "complete-6-ocr-review.json"
    if not c6_out.exists():
        pages_17 = list(range(133, 150))
        res_17 = run_bounded_ocr(c6["path"], pages_17, max_workers=2, dpi=150)
        c6_payload = {
            "bookId": "complete-6",
            "asset": c6["sha256"],
            "source": c6["originalName"],
            "reviewedPages": pages_17,
            "recoveredCount": sum(1 for r in res_17 if r["recoverable"]),
            "pages": res_17,
        }
        c6_out.write_text(json.dumps(c6_payload, indent=2, ensure_ascii=False))
        print(f"Complete-6 17-page OCR review: {c6_payload['recoveredCount']}/17 recoverable")
    else:
        c6_payload = json.loads(c6_out.read_text())
        print(f"Complete-6 17-page OCR review (cached): {c6_payload['recoveredCount']}/17 recoverable")

    # 2. Sample Complete IELTS 4-5 SB & WB back matter (TOC + Recording Scripts headers) to verify its 23 tracks
    c4_sb = next(r for r in staging if r["bookId"] == "complete-4" and r["category"] == "student-book")
    c4_wb = next(r for r in staging if r["bookId"] == "complete-4" and r["category"] == "workbook")
    c4_out = out_dir / "complete-4-backmatter-ocr.json"
    if not c4_out.exists():
        # Check SB TOC (pages 4-7) and Recording Script range (pages 159-182) + WB TOC/scripts (pages 3-4, 64-72)
        sb_pages = [4, 5, 6, 7] + list(range(159, 178))
        wb_pages = [3, 4] + list(range(64, 73))
        sb_res = run_bounded_ocr(c4_sb["path"], sb_pages, max_workers=2, dpi=120)
        wb_res = run_bounded_ocr(c4_wb["path"], wb_pages, max_workers=2, dpi=120)
        c4_payload = {
            "bookId": "complete-4",
            "studentBook": {"asset": c4_sb["sha256"], "pages": sb_res},
            "workbook": {"asset": c4_wb["sha256"], "pages": wb_res},
        }
        c4_out.write_text(json.dumps(c4_payload, indent=2, ensure_ascii=False))
        print(f"Complete-4 backmatter OCR done: SB={len(sb_res)} pages, WB={len(wb_res)} pages")
    else:
        print("Complete-4 backmatter OCR (cached)")


if __name__ == "__main__":
    main()
