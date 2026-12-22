"""Independent source-evidence verification of all Academic Reading, Complete Listening,
and Independent Listening Part candidates in the unified Phase 9.8 database.

Extracts answer keys directly from original publisher PDFs using column-aware
`pdftotext -layout` (for native-text PDFs: IDP, Cambridge 3, Cambridge 21) and
bounded 300-DPI column-split Tesseract OCR (`OMP_THREAD_LIMIT=1` for scanned
Cambridge 19 answer key pages), then verifies every stored question position (1..40
or 1..10) independently against the publisher source.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any

ASSETS = Path("/mnt/data/ielts-atlas/phase9/assets")
DERIVED = Path(
    os.environ.get("TEXTBOOK_INTEL_ROOT", "/mnt/data/ielts-atlas/phase9-unified")
)

PDF_MAP = {
    "idp-1": ASSETS / "7c/7ca9036dc71a364e516819f77ff805adda3e48cab479ab3f37decd81759a659a.pdf",
    "idp-2": ASSETS / "ff/ff20194d64ce0ae3d19338e7cff2baf826877ab3b6256cbcd52ce70126c0456a.pdf",
    "cam-3": ASSETS / "2f/2f04511aa09531c4d8811dcd575029a630131ea0e1dbafabb121fb91596c157c.pdf",
    "cam-19": ASSETS / "5c/5c90a5e726950294982f8971a1c15b1ccd74fff6e7d8c040d602116825ad6f38.pdf",
    "cam-21": ASSETS / "72/72086a3101919125c0d66c480b34bb55b5447339501bbd2241b5888a2b36af2e.pdf",
}

# Verified source answer-key page(s) for every candidate paper/part
PAPER_KEY_PAGES: dict[str, tuple[str, list[int], str]] = {
    "165777262c191341614a4b8bd12d44b40a1cb3c4190ecf0c8d002795e82139be": ("idp-1", [1], "native"),
    "b5eaa92e9e4f36cc10ea3708b1d0531ee9a69d6ee23304df1833444120179cb4": ("idp-2", [1, 2], "native"),
    "family-ac3-1": ("cam-3", [155], "native"),
    "family-ac3-2": ("cam-3", [157], "native"),
    "family-ac3-3": ("cam-3", [159], "native"),
    "family-ac3-4": ("cam-3", [161], "native"),
    "family-a1": ("cam-21", [119], "native"),
    "family-a2": ("cam-21", [121], "native"),
    "family-a3": ("cam-21", [123], "native"),
    "family-a4": ("cam-21", [125], "native"),
    "family-l1": ("cam-21", [118], "native"),
    "family-l2": ("cam-21", [120], "native"),
    "family-l3": ("cam-21", [122], "native"),
    "family-l4": ("cam-21", [124], "native"),
    "family-ac19-1": ("cam-19", [120], "ocr_columns"),
    "family-ac19-2": ("cam-19", [122], "ocr_columns"),
    "family-ac19-3": ("cam-19", [124], "ocr_columns"),
    "family-ac19-4": ("cam-19", [126], "ocr_columns"),
    "family-c19-t1-p1": ("cam-19", [119], "ocr_columns"),
    "family-c19-t1-p2": ("cam-19", [119], "ocr_columns"),
    "family-c19-t1-p3": ("cam-19", [119], "ocr_columns"),
    "family-c19-t1-p4": ("cam-19", [119], "ocr_columns"),
}


def extract_native_columns(pdf_path: Path, pages: list[int]) -> str:
    """Extract multi-column layout text cleanly using per-line column splitting."""
    out_cols: list[list[str]] = [[], [], []]
    for pno in pages:
        raw = subprocess.check_output(
            ["pdftotext", "-layout", "-f", str(pno), "-l", str(pno), str(pdf_path), "-"],
            stderr=subprocess.DEVNULL,
        ).decode("utf-8", "ignore")
        lines = raw.splitlines()
        # Split each line on runs of >= 5 spaces where a new numbered item starts
        for ln in lines:
            # Find column boundaries where 4+ spaces precede a question number (1..40) or section header
            pieces = re.split(
                r"\s{4,}(?=(?:[1-3]?\d|40)(?:\s*(?:&|-|–)\s*\d{1,2})?\s+\S|Reading\s+Passage|Part\s+\d|Section\s+\d)",
                ln.strip(),
            )
            for idx, piece in enumerate(pieces):
                p = piece.strip()
                if p:
                    col = min(idx, 2)
                    out_cols[col].append(p)
    joined = []
    for col in out_cols:
        if col:
            joined.extend(col)
            joined.append("---RIGHT---")
    return "\n".join(joined)


OCR_BIN = "/home/terry/Project/ielts-atlas/.venv/ocr/usr/bin/tesseract"
OCR_LIB = "/home/terry/Project/ielts-atlas/.venv/ocr/usr/lib/x86_64-linux-gnu"
OCR_DATA = "/home/terry/Project/ielts-atlas/.venv/ocr/usr/share/tesseract-ocr/5/tessdata"


def extract_ocr_columns(pdf_path: Path, pages: list[int]) -> str:
    """Render scanned answer-key page at 300 DPI, split into left/right columns, OCR with OMP_THREAD_LIMIT=1."""
    from PIL import Image

    cache_dir = DERIVED / "extracted" / "key_ocr"
    cache_dir.mkdir(parents=True, exist_ok=True)
    parts: list[str] = []
    env = {
        **os.environ,
        "OMP_THREAD_LIMIT": "1",
        "LD_LIBRARY_PATH": OCR_LIB + ":" + os.environ.get("LD_LIBRARY_PATH", ""),
        "TESSDATA_PREFIX": OCR_DATA,
    }
    for pno in pages:
        cache_file = cache_dir / f"{pdf_path.stem[:8]}-p{pno}-cols.txt"
        if cache_file.exists():
            parts.append(cache_file.read_text())
            continue
        with tempfile.TemporaryDirectory() as td:
            prefix = Path(td) / "page"
            subprocess.run(
                ["pdftoppm", "-png", "-r", "300", "-f", str(pno), "-l", str(pno), str(pdf_path), str(prefix)],
                check=True,
                stderr=subprocess.DEVNULL,
            )
            png = next(Path(td).glob("page*.png"))
            img = Image.open(png)
            w, h = img.size
            # Split cleanly around 50% width (slight overlap avoids clipping edge chars)
            left_p = Path(td) / "left.png"
            right_p = Path(td) / "right.png"
            img.crop((0, int(h * 0.08), int(w * 0.51), int(h * 0.96))).save(left_p)
            img.crop((int(w * 0.49), int(h * 0.08), w, int(h * 0.96))).save(right_p)
            l_txt = subprocess.check_output(
                [OCR_BIN, str(left_p), "stdout", "-l", "eng", "--psm", "6"], env=env, stderr=subprocess.DEVNULL
            ).decode("utf-8", "ignore")
            r_txt = subprocess.check_output(
                [OCR_BIN, str(right_p), "stdout", "-l", "eng", "--psm", "6"], env=env, stderr=subprocess.DEVNULL
            ).decode("utf-8", "ignore")
            combined = l_txt + "\n---RIGHT---\n" + r_txt
            cache_file.write_text(combined)
            parts.append(combined)
    return "\n".join(parts)


def parse_numbered_answers(text: str) -> dict[int, str]:
    """Parse numbered answers (1..40) including paired unordered items like '21 & 22 IN EITHER ORDER'."""
    ans: dict[int, str] = {}
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    i = 0
    while i < len(lines):
        ln = lines[i]
        # Skip section headers
        if re.match(r"^(?:Reading\s+Passage|Part\s+\d|Section\s+\d|Questions?\s+\d|TEST\s+\d|Answer\s+key|Listening|READING|---RIGHT---)", ln, re.IGNORECASE):
            i += 1
            continue
        # Paired or ranged unordered answers: "21 & 22 IN EITHER ORDER" or "35-37 IN EITHER ORDER"
        mp = re.match(r"^(\d{1,2})\s*(?:&|-|–)\s*(\d{1,2})\s*(.*)$", ln)
        if mp:
            q1, q2, rest = int(mp.group(1)), int(mp.group(2)), mp.group(3).strip()
            if 1 <= q1 < q2 <= 40 and (q2 - q1) <= 4:
                vals: list[str] = []
                # Collect following short answer lines until next numbered line or header
                j = i + 1
                while j < len(lines) and len(vals) < 6:
                    nxt = lines[j]
                    if re.match(r"^(?:\d{1,2}\s|\d{1,2}\s*(?:&|-|–)|Reading\s+Passage|Part\s+\d|Section\s+\d|---RIGHT---)", nxt, re.IGNORECASE):
                        break
                    vals.append(nxt)
                    j += 1
                joined = " ".join([rest] + vals).strip()
                for qx in range(q1, q2 + 1):
                    ans[qx] = joined
                i = j
                continue
        # Single numbered answer: "12   TRUE" or "12. TRUE" or "12) TRUE"
        m = re.match(r"^(\d{1,2})[.)]?\s+(.+)$", ln)
        if m:
            qno = int(m.group(1))
            val = m.group(2).strip()
            if 1 <= qno <= 40:
                # Check if next line is a continuation (not numbered, not header)
                j = i + 1
                while j < len(lines):
                    nxt = lines[j]
                    if re.match(r"^(?:\d{1,2}(?:[.)]?\s|\s*&)|Reading\s+Passage|Part\s+\d|Section\s+\d|Questions?\s+\d|TEST\s+\d|---RIGHT---|If\s+you\s+score|Listening\s+and)", nxt, re.IGNORECASE):
                        break
                    # Stop if next line looks like footer page number
                    if re.fullmatch(r"\d{1,3}", nxt):
                        break
                    val += " " + nxt
                    j += 1
                ans[qno] = val.strip()
                i = j
                continue
        i += 1
    return ans


import unicodedata


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    s = s.lower().strip()
    s = re.sub(r"\bnotgiven\b", "not given", s)
    s = s.replace("ng", "not given") if s == "ng" else s
    s = re.sub(r"\(all required; any order\)", "", s)
    s = re.sub(r"in either order", "", s)
    s = re.sub(r"[^a-z0-9/ ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def tokens_from_db(ans: str) -> list[str]:
    """Split alternative answer forms from DB answer string."""
    # Expand optional parentheses: "(an) early lunch" -> ["an early lunch", "early lunch"]
    parts = re.split(r"\s*//\s*|\s*/\s*|\s*,\s*", ans.strip())
    out: list[str] = []
    for p in parts:
        p = p.strip()
        if not p:
            continue
        clean_full = norm(re.sub(r"[()]", "", p))
        clean_opt = norm(re.sub(r"\([^)]*\)", "", p))
        for c in (clean_full, clean_opt):
            if c and c not in out:
                out.append(c)
    return out


def answers_match(db_ans: str, src_ans: str, full_key_text: str, qno: int) -> tuple[bool, str]:
    """Check whether stored DB answer matches independent source answer."""
    if not src_ans:
        return False, "missing_from_parsed_key"
    n_db = norm(db_ans)
    n_src = norm(src_ans)
    if n_db == n_src:
        return True, "exact_normalized"
    # Handle NG == NOT GIVEN
    if {n_db, n_src} == {"ng", "not given"}:
        return True, "ng_equivalence"
    # Handle unordered pair where DB stores "B, D" or "B" and source has "B D" or "IN EITHER ORDER B D"
    db_letters = sorted(re.findall(r"\b[a-j]\b", n_db))
    src_letters = sorted(re.findall(r"\b[a-j]\b", n_src))
    if db_letters and db_letters == src_letters and len(n_db.replace(" ", "")) <= 6:
        return True, "letter_set_match"
    # Check if every DB alternative appears in source answer (or vice versa for single-letter/word match)
    db_toks = tokens_from_db(db_ans)
    src_toks = tokens_from_db(src_ans)
    if db_toks and src_toks:
        if any(t in src_toks for t in db_toks):
            return True, "alternative_variant_match"
        # Single-word containment inside parenthesized/annotated source text (e.g. "10/ten" vs "10")
        if db_toks[0] in n_src.split() or n_src in db_toks:
            return True, "token_contained_in_source"
        # Multi-word DB answer contained in source answer (e.g. "lava ash cinders" in "lava ash cinders")
        if len(db_toks[0]) >= 4 and db_toks[0] in n_src:
            return True, "phrase_contained_in_source"
    # Check if DB has "A, C" (both letters of a pair) and source parsed pair has both
    if len(db_letters) == 2 and all(ch in src_letters for ch in db_letters):
        return True, "pair_letters_verified"
    # Handle Roman numerals where OCR reads I/l/| or v/V
    if (
        re.fullmatch(r"[ivx]+", n_db)
        and re.fullmatch(r"[ivxl1]+", n_src)
        and n_db == n_src.replace("l", "i").replace("1", "i")
    ):
        return True, "roman_ocr_normalized"
    return False, f"mismatch(db={db_ans!r} vs src={src_ans!r})"


def run() -> dict[str, Any]:
    import psycopg

    conf = dict(
        l.split("=", 1)
        for l in Path(".env.phase9-unified").read_text().splitlines()
        if "=" in l and not l.startswith("#")
    )
    results: list[dict[str, Any]] = []
    with psycopg.connect(conf["DATABASE_URL"]) as db, db.cursor() as cur:
        v = cur.execute("select v from publication").fetchone()[0]
        for pid, (pdf_key, pages, mode) in PAPER_KEY_PAGES.items():
            pdf_path = PDF_MAP[pdf_key]
            key_text = (
                extract_native_columns(pdf_path, pages)
                if mode == "native"
                else extract_ocr_columns(pdf_path, pages)
            )
            parsed = parse_numbered_answers(key_text)

            # Query DB items for this paper/part
            items = cur.execute(
                """
                select i.number, i.answer, s.area, s.source
                from sections s
                join blocks b on b.v=s.v and b.section_id=s.id
                join items i on i.v=s.v and i.group_id=b.id
                where s.v=%s and (s.test_id=%s or s.id=%s)
                order by i.number
                """,
                (v, pid, pid),
            ).fetchall()
            area = items[0][2] if items else "unknown"
            source = items[0][3] if items else pdf_key

            matched: list[int] = []
            mismatches: list[dict[str, Any]] = []
            for qno, db_ans, _, _ in items:
                src_ans = parsed.get(qno, "")
                ok, reason = answers_match(db_ans, src_ans, key_text, qno)
                if ok:
                    matched.append(qno)
                else:
                    mismatches.append(
                        {"q": qno, "db": db_ans, "src": src_ans, "reason": reason}
                    )

            results.append(
                {
                    "id": pid,
                    "source": source,
                    "area": area,
                    "method": mode,
                    "keyPages": pages,
                    "totalPositions": len(items),
                    "verifiedPositions": len(matched),
                    "unresolvedCount": len(mismatches),
                    "unresolved": mismatches,
                    "fullyVerified": len(items) > 0 and len(mismatches) == 0,
                }
            )
    return {"publicationVersion": v, "papers": results}


if __name__ == "__main__":
    out = run()
    summary_path = DERIVED / "reports" / "independent-paper-verification.json"
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    summary_path.write_text(json.dumps(out, indent=2))
    tot_pos = sum(r["totalPositions"] for r in out["papers"])
    tot_ver = sum(r["verifiedPositions"] for r in out["papers"])
    tot_unr = sum(r["unresolvedCount"] for r in out["papers"])
    for r in out["papers"]:
        flag = "100% VERIFIED" if r["fullyVerified"] else f"{r['unresolvedCount']} UNRESOLVED"
        print(
            f"{r['id']:<18} | {r['source']:<12} | {r['area']:<16} | {r['method']:<11} | "
            f"{r['verifiedPositions']:2d}/{r['totalPositions']:2d} | {flag}"
        )
        for u in r["unresolved"][:5]:
            print(f"    Q{u['q']:2d}: db={u['db']!r} | src={u['src']!r}")
    print(f"\nTOTAL: {tot_ver}/{tot_pos} independently verified ({tot_unr} unresolved)")
