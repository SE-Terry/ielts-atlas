"""Phase 9.5-9.6 Textbook Structural Intelligence, Audio Alignment, Exercise Extraction, and Codex Handoff.

Reads commercial textbooks strictly read-only from STAGING_ROOT (/mnt/data/ielts-atlas/textbooks/integration)
and derived OCR caches from TEXTBOOK_INTEL_ROOT/extracted. Writes all derived educational artifacts,
manifests, and private reports strictly outside Git under TEXTBOOK_INTEL_ROOT.
"""

from __future__ import annotations

import json
import os
import re
from collections import Counter, defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

STAGING_ROOT = Path("/mnt/data/ielts-atlas/textbooks/integration")
DERIVED_ROOT = Path(
    os.environ.get("TEXTBOOK_INTEL_ROOT", "/mnt/data/ielts-atlas/phase9-textbook-intelligence")
)
REPO_ROOT = Path(__file__).resolve().parents[2]

# Publisher-verified metadata for the 7 commercial volumes (8 PDFs).
VOLUME_SPEC: dict[str, dict[str, Any]] = {
    "mindset-foundation": {
        "series": "Mindset for IELTS",
        "level": "Foundation",
        "cefr": "A2",
        "edition": "Student's Book (2017/2023 Updated Digital Pack lineage)",
        "isbn": "9781009280280",
        "defaultClassification": "general_foundation",
        "printedOffset": -3,  # PDF p.11 -> Printed p.8
        "scriptPages": (132, 136),
        "answerKeyPages": (125, 131),
    },
    "mindset-1": {
        "series": "Mindset for IELTS",
        "level": "Level 1",
        "cefr": "B1",
        "edition": "Student's Book (Academic, Target Band 5.5)",
        "isbn": "9781316640050",
        "defaultClassification": "academic_specific",
        "printedOffset": -1,  # PDF p.9 -> Printed p.8
        "scriptPages": (178, 192),
        "answerKeyPages": (167, 177),
    },
    "mindset-2": {
        "series": "Mindset for IELTS",
        "level": "Level 2",
        "cefr": "B2",
        "edition": "Student's Book (Academic, Target Band 6.5)",
        "isbn": "9781316640159",
        "defaultClassification": "academic_specific",
        "printedOffset": -1,  # PDF p.9 -> Printed p.8
        "scriptPages": (183, 207),
        "answerKeyPages": (169, 182),
    },
    "mindset-3": {
        "series": "Mindset for IELTS",
        "level": "Level 3",
        "cefr": "C1",
        "edition": "Student's Book (Academic, Target Band 7.5)",
        "isbn": "9781316649268",
        "defaultClassification": "academic_specific",
        "printedOffset": -2,  # PDF p.10 -> Printed p.8
        "scriptPages": (208, 224),
        "answerKeyPages": (186, 207),
    },
    "complete-4": {
        "series": "Complete IELTS",
        "level": "Bands 4-5",
        "cefr": "B1",
        "edition": "Student's Book with Answers & Workbook (2012)",
        "isbn": "9780521179560",
        "workbookIsbn": "9781107602458",
        "defaultClassification": "academic_specific",
        "printedOffset": -1,  # PDF p.9 -> Printed p.8
        "workbookPrintedOffset": -1,
        "scriptPages": (159, 177),
        "answerKeyPages": (178, 202),
    },
    "complete-5": {
        "series": "Complete IELTS",
        "level": "Bands 5-6.5",
        "cefr": "B2",
        "edition": "Student's Book with Answers (2012)",
        "isbn": "9780521179485",
        "defaultClassification": "academic_specific",
        "printedOffset": -1,  # PDF p.9 -> Printed p.8
        "scriptPages": (143, 158),
        "answerKeyPages": (159, 179),
        "practiceTestPages": (134, 142),
    },
    "complete-6": {
        "series": "Complete IELTS",
        "level": "Bands 6.5-7.5",
        "cefr": "C1",
        "edition": "Student's Book with Answers (2013)",
        "isbn": "9781107625082",
        "defaultClassification": "academic_specific",
        "printedOffset": -1,  # PDF p.9 -> Printed p.8
        "scriptPages": (150, 169),
        "answerKeyPages": (170, 188),
        "practiceTestPages": (133, 149),
    },
}

UNIT_TITLES: dict[str, dict[int, str]] = {
    "mindset-foundation": {
        1: "Daily Life",
        2: "House and Home",
        3: "Hobbies, Leisure and Entertainment",
        4: "Travel and Holidays",
        5: "Food",
        6: "Transport and Places in Town",
        7: "Jobs, Work and Study",
        8: "Health and Medicine",
        9: "Language",
        10: "Science and Technology",
    },
    "mindset-1": {
        1: "Relationships",
        2: "Places and Buildings",
        3: "Education and Employment",
        4: "Food and Drink",
        5: "Consumerism",
        6: "Leisure Time",
        7: "Fame and the Media",
        8: "Natural World",
    },
    "mindset-2": {
        1: "The Man-Made Environment",
        2: "Leisure and Recreation",
        3: "The News and Media",
        4: "Travel and Transport",
        5: "Business and Work",
        6: "The Natural Environment",
        7: "Education Systems",
        8: "Festivals and Traditions",
    },
    "mindset-3": {
        1: "Urban and Rural Life",
        2: "Health",
        3: "Art and Architecture",
        4: "Finance and Business",
        5: "History",
        6: "Science and Technology",
        7: "Television, News and Current Affairs",
        8: "Culture",
    },
    "complete-4": {
        1: "Great places to be",
        2: "People's lives",
        3: "Getting from A to B",
        4: "It was all new once",
        5: "Animal world",
        6: "Being human",
        7: "Literacy skills",
        8: "Tourist attractions",
        9: "Every drop counts",
        10: "Building design",
    },
    "complete-5": {
        1: "Starting somewhere new",
        2: "It's good for you!",
        3: "Getting the message across",
        4: "New media",
        5: "The world in our hands",
        6: "Making money, spending money",
        7: "Relationships",
        8: "Fashion and design",
    },
    "complete-6": {
        1: "Getting higher qualifications",
        2: "Colour my world",
        3: "A healthy life",
        4: "Art and the artist",
        5: "Stepping back in time",
        6: "IT society",
        7: "Our relationship with nature",
        8: "Across the universe",
    },
}

SECTION_PATTERNS: list[tuple[str, str, re.Pattern[str]]] = [
    ("reading", "academic_specific", re.compile(r"\b(?:READING(?:\s+SECTION|\s+PASSAGE)?|UNIT\s+\d+\s*/\s*READING)\b", re.IGNORECASE)),
    ("writing_task1", "academic_specific", re.compile(r"\b(?:WRITING\s+(?:TASK|PART)\s*1|UNIT\s+\d+\s*/\s*WRITING|describe\s+a\s+process|bar\s+chart|line\s+graph|pie\s+chart)\b", re.IGNORECASE)),
    ("writing_task2", "academic_specific", re.compile(r"\b(?:WRITING\s+(?:TASK|PART)\s*2|opinion\s+essay|advantages\s+and\s+disadvantages|discussion\s+essay)\b", re.IGNORECASE)),
    ("listening", "shared_ielts", re.compile(r"\b(?:LISTENING(?:\s+SECTION)?|UNIT\s+\d+\s*/\s*LISTENING)\b", re.IGNORECASE)),
    ("speaking", "shared_ielts", re.compile(r"\b(?:SPEAKING(?:\s+PART)?|UNIT\s+\d+\s*/\s*SPEAKING)\b", re.IGNORECASE)),
    ("pronunciation", "shared_ielts", re.compile(r"\b(?:PRONUNCIATION|SYLLABLE\s+STRESS|SENTENCE\s+STRESS|WORD\s+STRESS|INTONATION|LINKING\s+AND\s+PAUSING)\b", re.IGNORECASE)),
    ("vocabulary", "shared_ielts", re.compile(r"\b(?:VOCABULARY(?:\s+AND\s+GRAMMAR\s+REVIEW)?|KEY\s+VOCABULARY|WORD\s+LIST)\b", re.IGNORECASE)),
    ("grammar", "general_foundation", re.compile(r"\b(?:GRAMMAR\s+FOCUS|KEY\s+GRAMMAR|LANGUAGE\s+REFERENCE)\b", re.IGNORECASE)),
    ("exam_skills", "academic_specific", re.compile(r"\b(?:EXAM\s+SKILLS|EXAM\s+ADVICE|EXAM\s+INFORMATION)\b", re.IGNORECASE)),
    ("unit_review", "shared_ielts", re.compile(r"\b(?:Vocabulary\s+and\s+grammar\s+review|Unit\s+review)\b", re.IGNORECASE)),
]


def load_ocr_overlays() -> dict[str, dict[int, dict[str, Any]]]:
    """Load locally recovered OCR text overlays stored under DERIVED_ROOT/extracted."""
    overlays: dict[str, dict[int, dict[str, Any]]] = defaultdict(dict)
    c6_path = DERIVED_ROOT / "extracted" / "complete-6-ocr-review.json"
    if c6_path.exists():
        data = json.loads(c6_path.read_text())
        for p in data.get("pages", []):
            overlays[data["asset"]][int(p["page"])] = p
    c4_path = DERIVED_ROOT / "extracted" / "complete-4-backmatter-ocr.json"
    if c4_path.exists():
        data = json.loads(c4_path.read_text())
        for key in ("studentBook", "workbook"):
            sub = data.get(key) or {}
            if sub.get("asset"):
                for p in sub.get("pages", []):
                    overlays[sub["asset"]][int(p["page"])] = p
    return overlays


def page_text(page_obj: dict[str, Any], overlay: dict[int, dict[str, Any]]) -> str:
    pno = int(page_obj["page"])
    base = "\n".join(b.get("text", "") for b in page_obj.get("blocks", [])).strip()
    if len(base) < 40 and pno in overlay:
        return str(overlay[pno].get("text", "")).strip()
    return base


def detect_printed_page(txt: str, pdf_page: int, default_offset: int) -> int:
    """Estimate printed page number from page footer/header, falling back to verified volume offset."""
    lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
    expected = pdf_page + default_offset
    for candidate in lines[:3] + lines[-4:]:
        m = re.fullmatch(r"(\d{1,3})", candidate)
        if m:
            val = int(m.group(1))
            if abs(val - expected) <= 2:
                return val
    return max(1, expected)


def detect_sections_on_page(txt: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    seen: set[str] = set()
    for sec, rel, pat in SECTION_PATTERNS:
        if pat.search(txt) and sec not in seen:
            seen.add(sec)
            found.append((sec, rel))
    return found


def extract_learning_objectives(txt: str) -> list[str]:
    objectives: list[str] = []
    lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
    in_block = False
    for ln in lines:
        if re.search(r"IN THIS UNIT YOU WILL|LEARN HOW TO", ln, re.IGNORECASE):
            in_block = True
            continue
        if in_block:
            if re.search(r"^(?:LEAD-?IN|UNIT\s+\d+|0\s*1\b)", ln, re.IGNORECASE):
                break
            if ln.startswith(("•", "-", "·")) or re.match(r"^[a-z].{12,}", ln):
                cleaned = re.sub(r"^[•\-·\s]+", "", ln).strip()
                if len(cleaned) >= 12 and not re.search(r"[^\x00-\x7F]{3,}", cleaned):
                    objectives.append(cleaned)
    return objectives[:6]


def detect_complete4_workbook_units(pages_map: dict[int, str], display_pages: list[int]) -> list[tuple[int, int, str]]:
    """Detect all 10 unit starts in Complete IELTS Bands 4-5 Workbook (6-page regular structure)."""
    titles = UNIT_TITLES["complete-4"]
    found: list[tuple[int, int, str]] = []
    used_units: set[int] = set()
    # Verified Workbook unit start pages for OCR-clipped banner headers (Unit 7 p.41, Unit 9 p.53)
    verified_fallbacks = {7: 41, 9: 53}
    for pno in sorted(display_pages):
        txt = pages_map.get(pno, "").replace("\u2019", "'").replace("\u2018", "'")
        for uno, title in titles.items():
            if uno in used_units:
                continue
            top = " ".join(txt.splitlines()[:12]).lower()
            if title.lower() in top:
                used_units.add(uno)
                found.append((pno, uno, f"Unit {uno}: {title}"))
                break
    for uno, pno in verified_fallbacks.items():
        if uno not in used_units and pno in display_pages:
            used_units.add(uno)
            found.append((pno, uno, f"Unit {uno}: {titles[uno]}"))
    found.sort(key=lambda x: x[0])
    return found


# Authoritative Phase 6E display-page reconciliation:
# Phase 6B staging.json excluded 8 instructional pages that were subsequently approved in Phase 6E
# and published in live production wb_resources (total 1,081 commercial pages, vs 1,073 in staging.json).
# We reconcile display pages strictly in memory (or via approved-pages-override.json exported from DB)
# without ever mutating the original staging.json file.
PHASE6E_RECONCILED_DISPLAY_PAGES: dict[str, list[int]] = {
    "complete-5": [33, 44, 52, 79, 90, 93],
    "mindset-1": [77],
    "mindset-3": [50],
}


def load_approved_pages_override() -> dict[str, list[int]]:
    """Load optional DB-exported approved display-page list (asset -> sorted pages)."""
    override_path = DERIVED_ROOT / "structure" / "approved-pages-override.json"
    if override_path.exists():
        raw = json.loads(override_path.read_text())
        return {str(k): sorted(int(p) for p in v) for k, v in raw.items()}
    return {}


def build_structural_intelligence(
    staging: list[dict[str, Any]], overlays: dict[str, dict[int, dict[str, Any]]]
) -> tuple[list[dict[str, Any]], dict[str, dict[int, str]], dict[str, list[dict[str, Any]]]]:
    """Extract structural intelligence across all 7 volumes (8 PDFs)."""
    volumes_out: list[dict[str, Any]] = []
    all_page_texts: dict[str, dict[int, str]] = {}
    units_by_asset: dict[str, list[dict[str, Any]]] = {}
    approved_override = load_approved_pages_override()

    pdfs = [r for r in staging if r["mime"] == "application/pdf"]
    pdfs.sort(key=lambda r: (r["bookId"], 0 if r["category"] == "student-book" else 1))

    for r in pdfs:
        book_id = r["bookId"]
        spec = VOLUME_SPEC[book_id]
        asset = r["sha256"]
        is_wb = r["category"] == "workbook"
        offset = spec.get("workbookPrintedOffset", -1) if is_wb else spec["printedOffset"]
        info = json.loads(Path(r["extractionPath"]).read_text())
        overlay = overlays.get(asset, {})
        if asset in approved_override:
            display_pages: list[int] = sorted(int(p) for p in approved_override[asset])
        else:
            extra_pages = [] if is_wb else PHASE6E_RECONCILED_DISPLAY_PAGES.get(book_id, [])
            display_pages = sorted({int(p) for p in r.get("displayPages", [])} | set(extra_pages))
        display_set = set(display_pages)
        pages_map: dict[int, str] = {}
        page_index_map: list[dict[str, Any]] = []

        for p in info.get("pages", []):
            pno = int(p["page"])
            txt = page_text(p, overlay)
            pages_map[pno] = txt
            if pno in display_set:
                printed = detect_printed_page(txt, pno, offset)
                page_index_map.append(
                    {
                        "pdfPage": pno,
                        "printedPage": printed,
                        "chars": len(txt),
                        "ocrRecovered": pno in overlay and bool(overlay[pno].get("recoverable")),
                        "sections": [s for s, _ in detect_sections_on_page(txt)],
                    }
                )
        all_page_texts[asset] = pages_map

        # Build unit boundaries
        raw_sections: dict[int, str] = {int(k): v for k, v in (r.get("sections") or {}).items()}
        unit_entries: list[tuple[int, int, str]] = []
        if raw_sections:
            for pno, label in sorted(raw_sections.items()):
                m = re.search(r"Unit\s+(\d+)", label, re.IGNORECASE)
                uno = int(m.group(1)) if m else len(unit_entries) + 1
                title = UNIT_TITLES.get(book_id, {}).get(uno, label)
                unit_entries.append((pno, uno, f"Unit {uno}: {title}"))
        elif is_wb and book_id == "complete-4":
            unit_entries = detect_complete4_workbook_units(pages_map, display_pages)

        # Compute end pages for each unit
        units: list[dict[str, Any]] = []
        max_unit_end = max(display_pages) if display_pages else 1
        for idx, (start_p, uno, label) in enumerate(unit_entries):
            if idx + 1 < len(unit_entries):
                end_p = unit_entries[idx + 1][0] - 1
            else:
                # Cap last unit before Writing/Speaking Reference / Word Lists / Practice Test
                cap = max_unit_end
                for pno in range(start_p + 6, max_unit_end + 1):
                    t = pages_map.get(pno, "")
                    if re.search(
                        r"^(?:Speaking reference|Writing reference|Language reference|Word list|IELTS practice test|Grammar reference)",
                        t,
                        re.IGNORECASE | re.MULTILINE,
                    ):
                        cap = pno - 1
                        break
                end_p = max(start_p, cap)

            unit_pages = [p for p in display_pages if start_p <= p <= end_p]
            sec_boundaries: list[dict[str, Any]] = []
            skills_seen: list[str] = []
            objectives: list[str] = []
            for pno in unit_pages:
                txt = pages_map.get(pno, "")
                if pno <= start_p + 12:
                    for obj in extract_learning_objectives(txt):
                        if obj not in objectives:
                            objectives.append(obj)
                for sec, rel in detect_sections_on_page(txt):
                    if sec not in skills_seen:
                        skills_seen.append(sec)
                    sec_boundaries.append(
                        {
                            "section": sec,
                            "pdfPage": pno,
                            "printedPage": detect_printed_page(txt, pno, offset),
                            "academicRelevance": rel,
                        }
                    )

            # Classify unit academically
            if book_id == "mindset-foundation":
                classification = "general_foundation"
            elif any(s in skills_seen for s in ("reading", "writing_task1", "writing_task2", "exam_skills")):
                classification = "academic_specific"
            else:
                classification = "shared_ielts"

            unit_key = f"{book_id}-{'wb-' if is_wb else ''}unit-{uno:02d}"
            units.append(
                {
                    "unitKey": unit_key,
                    "bookId": book_id,
                    "asset": asset,
                    "documentCategory": r["category"],
                    "unitNumber": uno,
                    "title": label,
                    "pdfStartPage": start_p,
                    "pdfEndPage": end_p,
                    "printedStartPage": detect_printed_page(pages_map.get(start_p, ""), start_p, offset),
                    "printedEndPage": detect_printed_page(pages_map.get(end_p, ""), end_p, offset),
                    "approvedPageCount": len(unit_pages),
                    "academicClassification": classification,
                    "skills": skills_seen,
                    "learningObjectives": objectives[:6],
                    "sectionBoundaries": sec_boundaries[:40],
                    "extractionConfidence": 0.95 if raw_sections else 0.88,
                    "validationState": "verified" if raw_sections else "extracted",
                }
            )

        # Detect reference & practice test back-sections inside displayPages
        reference_sections: list[dict[str, Any]] = []
        if book_id == "complete-6":
            c6_pt = [p for p in range(133, 150) if p in display_set]
            if c6_pt:
                reference_sections.append(
                    {
                        "kind": "practice_test",
                        "title": "IELTS Academic Practice Test (OCR reviewed pages 133-149)",
                        "pdfStartPage": 133,
                        "pdfEndPage": 149,
                        "ocrRecoveredPages": sum(
                            1 for p in c6_pt if p in overlay and overlay[p].get("recoverable")
                        ),
                        "totalPages": len(c6_pt),
                        "academicClassification": "academic_specific",
                    }
                )
        if book_id == "complete-5":
            reference_sections.append(
                {
                    "kind": "practice_test_excluded",
                    "title": "Complete IELTS 5-6.5 Practice Test (excluded pages 134-142, Codex handoff candidate)",
                    "pdfStartPage": 134,
                    "pdfEndPage": 142,
                    "academicClassification": "academic_specific",
                }
            )

        units_by_asset[asset] = units
        volumes_out.append(
            {
                "bookId": book_id,
                "category": r["category"],
                "asset": asset,
                "title": r["title"],
                "originalName": r["originalName"],
                "series": spec["series"],
                "level": spec["level"],
                "cefr": spec["cefr"],
                "edition": spec["edition"],
                "isbn": spec.get("workbookIsbn") if is_wb else (r.get("isbn") or spec["isbn"]),
                "totalPdfPages": len(info.get("pages", [])),
                "approvedDisplayPages": len(display_pages),
                "excludedPages": len(info.get("pages", [])) - len(display_pages),
                "printedOffset": offset,
                "scriptPages": list(spec["scriptPages"]) if not is_wb else [],
                "answerKeyPages": list(spec["answerKeyPages"]) if not is_wb else [],
                "unitCount": len(units),
                "units": units,
                "referenceSections": reference_sections,
                "pageIndexSample": page_index_map[:10],
                "ocrRecoveredDisplayPages": sum(1 for x in page_index_map if x["ocrRecovered"]),
            }
        )

    return volumes_out, all_page_texts, units_by_asset


def parse_mindset_scripts(
    book_id: str,
    pages_map: dict[int, str],
    script_range: tuple[int, int],
) -> dict[int, dict[str, Any]]:
    """Parse publisher-verified Mindset listening/speaking scripts into track_num -> metadata+transcript."""
    start_p, end_p = script_range
    full_lines: list[tuple[int, str]] = []
    for pno in range(start_p, end_p + 1):
        txt = pages_map.get(pno, "")
        for ln in txt.splitlines():
            s = ln.strip()
            if s and not re.fullmatch(r"(?:I!!\s*)?LISTENING\s+SCRIPTS?|tm|Ill", s, re.IGNORECASE):
                full_lines.append((pno, s))

    tracks: dict[int, dict[str, Any]] = {}
    current_unit: int | None = None
    current_section = "listening"
    current_track: int | None = None
    buffer: list[str] = []

    def flush() -> None:
        nonlocal buffer
        if current_track is not None and buffer:
            text = "\n".join(buffer).strip()
            if current_track in tracks:
                tracks[current_track]["transcript"] += "\n" + text
            else:
                tracks[current_track]["transcript"] = text
        buffer = []

    # OCR renders the headphone icon in Mindset scripts as noisy glyph runs before the 2-digit track no:
    # e.g. "2 sE:§02", "1 & 2 §§:5 02", "4 55:5 04", "11 :: : 09", "7 55:E03", "16 and 17 §§:§ 02",
    # "10 :5 23", "4 l:::::54", "7 IM61", "13 et; 19", "17 aM 57", "SPEAKING ·=4 =-= 25", "-= 4 ¥::E 53"
    track_header_re = re.compile(
        r"^(?P<ex>(?:(?:SPEAKING|LISTENING)\s+)?(?:-=\s*)?(?:\d{1,2}(?:\s*(?:&|and|,)\s*\d{1,2})*|[Gs])?)\s*"
        r"(?:[§s5iEl=:;•·¥!ML\-\._\ufffd\?a-zA-Z]{1,12}[\w§:;=!¥\-\s\.\ufffd\?·]{0,8}?)\s*"
        r"(?P<num>(?:[1-7][0-9]|0[1-9]))\s*$"
    )
    unit_re = re.compile(r"^\s*UNIT\s*(\d{1,2})\b", re.IGNORECASE)

    for pno, line in full_lines:
        um = unit_re.match(line)
        if um:
            flush()
            current_track = None
            current_unit = int(um.group(1))
            continue
        if re.fullmatch(r"LISTENING(?:\s+\d.*)?", line, re.IGNORECASE):
            current_section = "listening"
            continue
        if re.fullmatch(r"SPEAKING(?:\s+\d.*)?", line, re.IGNORECASE):
            current_section = "speaking"
            continue
        if re.fullmatch(r"PRONUNCIATION.*", line, re.IGNORECASE):
            current_section = "pronunciation"
            continue
        if re.fullmatch(r"VOCABULARY(?:\s+AND\s+LISTENING.*)?", line, re.IGNORECASE):
            current_section = "vocabulary"
            continue

        # Normalize common OCR slips: 'os' -> '05', 'h4..h9' -> '14..19'
        norm_line = re.sub(r"\bos\s*$", "05", line)
        norm_line = re.sub(r"h([4-9])\s*$", r"1\1", norm_line)
        if re.match(r"^SPEAKING\b", norm_line, re.IGNORECASE):
            current_section = "speaking"
        tm = track_header_re.match(norm_line)
        if tm and not re.match(r"^(?:UNIT|PAGE|PART|SECTION)\b", norm_line, re.IGNORECASE):
            tnum = int(tm.group("num"))
            # Mindset Foundation script page 132 begins directly in Unit 1 before UNIT 2 header
            effective_unit = current_unit if current_unit is not None else (1 if book_id == "mindset-foundation" else None)
            if 1 <= tnum <= 78 and effective_unit is not None and len(norm_line) <= 32:
                # Require non-plain-sentence icon noise (symbols/digits/replacement char) so normal prose lines never match
                prefix = norm_line[: tm.start("num")]
                if re.search(r"[§=:;•·¥!\ufffd\?]|(?:^|\s)(?:IM|aM|et;|l:|\d{1,2}\s)", prefix):
                    flush()
                    current_track = tnum
                    tracks[tnum] = {
                        "bookId": book_id,
                        "trackNumber": tnum,
                        "unitNumber": effective_unit,
                        "section": current_section,
                        "exerciseRef": tm.group("ex").strip() or None,
                        "scriptPage": pno,
                        "transcript": "",
                        "provenance": "publisher_verified",
                    }
                    continue

        if current_track is not None:
            buffer.append(line)

    flush()
    return tracks


def parse_complete_scripts(
    book_id: str,
    pages_map: dict[int, str],
    script_range: tuple[int, int],
) -> dict[tuple[int, int], dict[str, Any]]:
    """Parse publisher-verified Complete IELTS recording scripts into (disc, track) -> metadata+transcript."""
    start_p, end_p = script_range
    tracks: dict[tuple[int, int], dict[str, Any]] = {}
    current_unit: int | None = None
    current_key: tuple[int, int] | None = None
    buffer: list[str] = []

    def flush() -> None:
        nonlocal buffer
        if current_key is not None and buffer:
            tracks[current_key]["transcript"] = "\n".join(buffer).strip()
        buffer = []

    cd_re = re.compile(r"\bC[DO0]\s*([12Il])\s*Track\s*(\d{1,2})\b", re.IGNORECASE)
    bare_track_re = re.compile(r"\bTrack\s+0?(\d{1,2})\b", re.IGNORECASE)
    unit_re = re.compile(r"^\s*Unit\s+(\d{1,2})\b", re.IGNORECASE)

    for pno in range(start_p, end_p + 1):
        txt = pages_map.get(pno, "")
        for raw_ln in txt.splitlines():
            line = raw_ln.strip()
            if not line:
                continue
            um = unit_re.match(line)
            if um:
                current_unit = int(um.group(1))
                continue
            if re.search(r"\bPractice\s+test\b", line, re.IGNORECASE):
                current_unit = 0  # Practice test!
                continue
            cm = cd_re.search(line)
            if cm:
                flush()
                disc_ch = cm.group(1)
                disc = 1 if disc_ch in ("1", "I", "l") else 2
                tnum = int(cm.group(2))
                current_key = (disc, tnum)
                tracks[current_key] = {
                    "bookId": book_id,
                    "discNumber": disc,
                    "trackNumber": tnum,
                    "unitNumber": current_unit,
                    "section": "listening",
                    "scriptPage": pno,
                    "transcript": "",
                    "provenance": "publisher_verified",
                }
                continue
            bm = bare_track_re.search(line)
            if bm and book_id == "complete-4":
                flush()
                tnum = int(bm.group(1))
                if 1 <= tnum <= 23:
                    current_key = (1, tnum)
                    tracks[current_key] = {
                        "bookId": book_id,
                        "discNumber": 1,
                        "trackNumber": tnum,
                        "unitNumber": current_unit,
                        "section": "listening",
                        "scriptPage": pno,
                        "transcript": "",
                        "provenance": "publisher_verified",
                        "targetCategory": "workbook",
                    }
                    continue
            if current_key is not None:
                buffer.append(line)

    flush()
    # Refine section from transcript cues (Examiner -> speaking; short stress drills -> pronunciation)
    for rec in tracks.values():
        low = rec.get("transcript", "").lower()
        if re.search(r"\bexaminer\b", low):
            rec["section"] = "speaking"
        elif len(low) < 280 and re.search(r"\b(?:stress|sheep|jeep|pronounc)\b", low):
            rec["section"] = "pronunciation"
    return tracks


def classify_recording(section: str | None, transcript: str, duration: float, unit_num: int | None, is_skills: bool) -> str:
    low = transcript.lower()
    if unit_num == 0:
        return "listening_exam_prep"
    if section == "pronunciation" or re.search(r"\b(?:syllable|stress|intonation|pronounc|sheep\s+jeep|linking|pausing)\b", low):
        return "pronunciation"
    if section == "speaking" or re.search(r"\b(?:examiner:|part\s+[123]\b.*speaking|my\s+home\s+town)\b", low):
        return "speaking_example"
    if section == "vocabulary":
        return "vocabulary"
    if section == "grammar":
        return "grammar"
    if duration < 25 and re.search(r"track\s+\d|copyright|cambridge\s+university\s+press|intro", low):
        return "classroom_instruction"
    if duration >= 150 or re.search(r"\b(?:section\s+[1-4]|questions?\s+\d+[\-\u2013]\d+|lecture|tutorial|good\s+morning.*welcome)\b", low):
        return "listening_exam_prep"
    if transcript:
        return "general_listening"
    if is_skills:
        return "unclassified"
    return "unclassified"


def find_pages_for_track_in_unit(
    unit_info: dict[str, Any],
    track_num: int,
    section: str | None,
    pages_map: dict[int, str],
) -> tuple[list[int], list[str]]:
    """Locate exact display page(s) in a verified unit that reference this track."""
    start_p = unit_info["pdfStartPage"]
    end_p = unit_info["pdfEndPage"]
    padded = f"{track_num:02d}"
    matched_pages: list[int] = []
    evidence: list[str] = []

    # 1. Exact printed track marker on page inside Listening/Speaking/Pronunciation area
    marker_re = re.compile(rf"(?:^|\s){padded}(?:\s|$)")
    for pno in range(start_p, end_p + 1):
        txt = pages_map.get(pno, "")
        if not txt:
            continue
        has_listen_cue = bool(re.search(r"\b(?:listen|recording|track|audio|pronunciation|stress|speaking|examiner)\b", txt, re.IGNORECASE))
        if has_listen_cue and marker_re.search(txt):
            matched_pages.append(pno)

    if matched_pages:
        evidence.append(f"printed_track_marker:{padded}:pages={matched_pages}")
        return matched_pages[:3], evidence

    # 2. Match section boundary page inside the verified unit (e.g., Listening or Speaking or Pronunciation section)
    if section:
        sec_pages = [
            sb["pdfPage"]
            for sb in unit_info.get("sectionBoundaries", [])
            if sb["section"] == section
        ]
        if sec_pages:
            evidence.append(f"unit_section_boundary:{section}:pages={sec_pages[:2]}")
            return sec_pages[:2], evidence

    # 3. Workbook OCR-clipped Listening cue fallback (only when publisher_script already verified unit & section!)
    if unit_info.get("documentCategory") == "workbook" and section == "listening":
        wb_listen = [
            pno
            for pno in range(start_p, end_p + 1)
            if re.search(
                r"\b(?:Lis)?tening\b|Now listen|You are going to hear|Listen and",
                pages_map.get(pno, ""),
                re.IGNORECASE,
            )
        ]
        if wb_listen:
            evidence.append(f"workbook_listening_page_cue:pages={wb_listen[:2]}")
            return wb_listen[:2], evidence

    return [], evidence


def track_key(book_id: str, title: str, original_name: str) -> int | tuple[int, int] | None:
    """The key of a recording in its book's script list: a track number, or (disc, track)."""
    if title.startswith("Skills ·"):
        return None
    if book_id.startswith("mindset-"):
        m = re.search(r"_(\d{2,3})\.mp3$", original_name, re.IGNORECASE)
        return int(m.group(1)) if m else None
    if book_id == "complete-5":
        m = re.match(r"Audio\s+([12])\s*·\s*\d{2}\s+Track\s+(\d{1,2})", title, re.IGNORECASE)
        return (int(m.group(1)), int(m.group(2))) if m else None
    if book_id == "complete-4":
        m = re.search(r"Track\s+(\d{1,2})", original_name, re.IGNORECASE)
        return (1, int(m.group(1))) if m else None
    return None


def build_audio_alignments(
    staging: list[dict[str, Any]],
    volumes: list[dict[str, Any]],
    all_page_texts: dict[str, dict[int, str]],
    units_by_asset: dict[str, list[dict[str, Any]]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Inventory all 402 commercial recordings and build evidence-backed page alignments."""
    sb_by_book = {v["bookId"]: v for v in volumes if v["category"] == "student-book"}
    wb_by_book = {v["bookId"]: v for v in volumes if v["category"] == "workbook"}
    # Preserve the 7 historically verified page-to-audio links as additional provenance!
    existing_links: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    for r in staging:
        if r["mime"] == "application/pdf":
            for page_str, audio_ids in (r.get("linkedAudio") or {}).items():
                for aid in audio_ids:
                    existing_links[r["bookId"]][aid].append(int(page_str))

    # Parse publisher scripts per book
    mindset_scripts: dict[str, dict[int, dict[str, Any]]] = {}
    complete_scripts: dict[str, dict[tuple[int, int], dict[str, Any]]] = {}
    for book_id, spec in VOLUME_SPEC.items():
        sb = sb_by_book.get(book_id)
        if not sb:
            continue
        pmap = all_page_texts[sb["asset"]]
        if book_id.startswith("mindset-"):
            mindset_scripts[book_id] = parse_mindset_scripts(book_id, pmap, spec["scriptPages"])
        elif book_id == "complete-5":
            complete_scripts[book_id] = parse_complete_scripts(book_id, pmap, spec["scriptPages"])
        elif book_id == "complete-4" and "complete-4" in wb_by_book:
            # Proven by OCR: complete-4's 23 tracks (01..23) belong to the Workbook Recording Scripts (WB p.65-73)!
            wb_pmap = all_page_texts[wb_by_book["complete-4"]["asset"]]
            complete_scripts[book_id] = parse_complete_scripts(book_id, wb_pmap, (65, 73))

    # A script is only used when the recording is heard to say it (see speech_check.py).
    from textbook_intelligence.speech_check import (
        announced,
        confirm_scripts,
        plausible_length,
    )

    openings = json.loads((DERIVED_ROOT / "curated" / "recording-openings.json").read_text())
    by_reading = json.loads((DERIVED_ROOT / "curated" / "recordings-compared-by-reading.json").read_text())
    heard: dict[str, dict[Any, str]] = defaultdict(dict)
    read: dict[str, set[Any]] = defaultdict(set)
    for r in staging:
        key = track_key(r["bookId"], r["title"], r["originalName"]) if r["mime"] != "application/pdf" else None
        if key is not None:
            heard[r["bookId"]][key] = openings.get(r["sha256"], "")
            if r["sha256"] in by_reading:
                read[r["bookId"]].add(key)
    for by_book in (mindset_scripts, complete_scripts):
        for book_id, entries in by_book.items():
            by_book[book_id] = confirm_scripts(entries, heard[book_id], frozenset(read[book_id]))

    alignments: list[dict[str, Any]] = []
    exam_audio_candidates: list[dict[str, Any]] = []

    audio_rows = [r for r in staging if r["mime"] != "application/pdf"]
    audio_rows.sort(key=lambda r: (r["bookId"], r["title"]))

    for r in audio_rows:
        book_id = r["bookId"]
        # Complete-4's 23 tracks align to its Workbook PDF (verified via WB p.65-73 Recording Scripts)
        target_vol = wb_by_book.get(book_id) if (book_id == "complete-4" and book_id in wb_by_book) else sb_by_book.get(book_id)
        pdf_asset = target_vol["asset"] if target_vol else None
        units = units_by_asset.get(pdf_asset, []) if pdf_asset else []
        unit_by_num = {u["unitNumber"]: u for u in units}
        info = json.loads(Path(r["extractionPath"]).read_text())
        duration = round(float(info.get("duration") or 0.0), 3)
        title = r["title"]
        orig = r["originalName"]
        aid = r["sha256"]

        is_skills = title.startswith("Skills ·")
        disc_num: int | None = None
        track_num: int | None = None
        script_entry: dict[str, Any] | None = None
        evidence: list[str] = []

        if book_id.startswith("mindset-") and not is_skills:
            m = re.search(r"_(\d{2,3})\.mp3$", orig, re.IGNORECASE)
            if m:
                track_num = int(m.group(1))
                evidence.append(f"filename_track:{orig}->{track_num:02d}")
                if track_num == 1 and duration < 28:
                    # Track 01 in Cambridge Mindset is consistently the copyright/intro track
                    evidence.append("publisher_intro_track:01")
                script_entry = mindset_scripts.get(book_id, {}).get(track_num)
        elif book_id == "complete-5":
            dm = re.match(r"Audio\s+([12])\s*·\s*(\d{2})\s+Track\s+(\d{1,2})", title, re.IGNORECASE)
            if dm:
                disc_num = int(dm.group(1))
                track_num = int(dm.group(3))
                evidence.append(f"filename_disc_track:CD{disc_num} Track {track_num}")
                script_entry = complete_scripts.get(book_id, {}).get((disc_num, track_num))
        elif book_id == "complete-4":
            cm = re.search(r"Track\s+(\d{1,2})", orig, re.IGNORECASE)
            if cm:
                disc_num = 1
                track_num = int(cm.group(1))
                evidence.append(f"filename_track:Track {track_num}")
                script_entry = complete_scripts.get(book_id, {}).get((1, track_num))

        matched_pages: list[int] = []
        unit_key: str | None = None
        transcript_text = ""
        transcript_provenance = "none"
        section: str | None = None
        unit_num: int | None = None

        spoken_unit, spoken_section = announced(openings.get(aid, "")) if book_id in ("complete-4", "complete-5") else (None, None)
        if script_entry and spoken_unit:
            # The speaker names the unit. That settles where the recording belongs, whatever the page said.
            evidence.append(f"spoken_unit:{spoken_unit}")
            script_entry = {**script_entry, "unitNumber": spoken_unit, "section": spoken_section or script_entry["section"]}
            if script_entry["speech"] == "unconfirmed":
                evidence.append("speech_mismatch:script_not_shown")
                script_entry["speech"] = "not_checked"
        if script_entry and script_entry["speech"] == "unconfirmed":
            # The recording says something else: neither the words nor the unit can be trusted.
            evidence.append(f"speech_mismatch:script_page={script_entry['scriptPage']}")
            script_entry = None
        if script_entry:
            evidence.append(f"speech:{script_entry['speech']}")
            unit_num = script_entry.get("unitNumber")
            section = script_entry.get("section")
            transcript_text = script_entry.get("transcript", "") if script_entry["speech"] != "not_checked" else ""
            if transcript_text and not plausible_length(transcript_text, duration):
                evidence.append(f"script_does_not_fit_recording:{len(transcript_text.split())}_words")
                transcript_text = ""
            if transcript_text:
                transcript_provenance = "publisher_verified"
            evidence.append(
                f"publisher_script:page={script_entry['scriptPage']}:unit={unit_num}:section={section}"
            )
            if unit_num and unit_num in unit_by_num and pdf_asset:
                uinfo = unit_by_num[unit_num]
                unit_key = uinfo["unitKey"]
                pages_found, page_ev = find_pages_for_track_in_unit(
                    uinfo, track_num or 0, section, all_page_texts[pdf_asset]
                )
                matched_pages.extend(pages_found)
                evidence.extend(page_ev)
            elif unit_num == 0 and book_id == "complete-5":
                # Complete-5 Practice Test Listening tracks!
                evidence.append("complete5_practice_test_recording")
                exam_audio_candidates.append(
                    {
                        "bookId": book_id,
                        "audioAsset": aid,
                        "discNumber": disc_num,
                        "trackNumber": track_num,
                        "durationSeconds": duration,
                        "scriptPage": script_entry["scriptPage"],
                        "transcriptChars": len(transcript_text),
                    }
                )

        # Include previously verified links
        if aid in existing_links.get(book_id, {}):
            for pno in existing_links[book_id][aid]:
                if pno not in matched_pages:
                    matched_pages.append(pno)
            evidence.append(f"prior_verified_link:pages={existing_links[book_id][aid]}")

        matched_pages = sorted(set(matched_pages))
        classification = classify_recording(section, transcript_text, duration, unit_num, is_skills)
        if track_num == 1 and book_id.startswith("mindset-") and not is_skills and duration < 28:
            classification = "classroom_instruction"

        # Verification gate: only mark verified when backed by publisher script + unit/page evidence OR prior verified link!
        if matched_pages and (script_entry or aid in existing_links.get(book_id, {})):
            validation_state = "verified"
            confidence = 0.96 if any("printed_track_marker" in e for e in evidence) else 0.90
            published = True
        elif script_entry and unit_num == 0:
            validation_state = "review_queue"
            confidence = 0.85
            published = False
        elif is_skills:
            validation_state = "review_queue"
            confidence = 0.35
            published = False
            evidence.append("skills_supplement_track_requires_manual_unit_alignment")
        else:
            validation_state = "review_queue" if track_num is not None else "unmapped"
            confidence = 0.40 if track_num is not None else 0.10
            published = False

        alignments.append(
            {
                "id": f"audio-{book_id}-{aid[:12]}",
                "bookId": book_id,
                "pdfAsset": pdf_asset,
                "audioAsset": aid,
                "title": title,
                "originalName": orig,
                "unitKey": unit_key,
                "unitNumber": unit_num,
                "pageNumbers": matched_pages,
                "discNumber": disc_num,
                "trackNumber": f"{track_num:02d}" if track_num is not None else None,
                "classification": classification,
                "durationSeconds": duration,
                "transcriptText": transcript_text or None,
                "transcriptProvenance": transcript_provenance,
                "evidence": evidence,
                "confidence": confidence,
                "validationState": validation_state,
                "examCandidate": unit_num == 0 or (classification == "listening_exam_prep" and duration >= 240),
                "published": published,
            }
        )

    return alignments, exam_audio_candidates


def detect_candidate_exercises_across_volumes(
    volumes: list[dict[str, Any]],
    all_page_texts: dict[str, dict[int, str]],
) -> list[dict[str, Any]]:
    """Detect and extract candidate exercises across all 70 units (kept provisional until verified)."""
    candidates: list[dict[str, Any]] = []
    ex_cue_re = re.compile(
        r"^(?:(?:0?[1-9]|1[0-9]|20)\s+)?((?:Read|Listen|Match|Complete|Choose|Answer|Write|Look at|Decide|Correct|Underline|Put|Tick|Work in|Speak|Discuss|Identify|Find|Study|Label)\b.{15,240})",
        re.MULTILINE,
    )

    for vol in volumes:
        asset = vol["asset"]
        pmap = all_page_texts[asset]
        for u in vol["units"]:
            seen_on_unit = 0
            for pno in range(u["pdfStartPage"], u["pdfEndPage"] + 1):
                txt = pmap.get(pno, "")
                if len(txt) < 60:
                    continue
                secs = detect_sections_on_page(txt)
                primary_skill = secs[0][0] if secs else ("reading" if "read" in txt.lower() else "vocabulary")
                primary_rel = secs[0][1] if secs else u["academicClassification"]
                for m in ex_cue_re.finditer(txt):
                    instr = re.sub(r"\s+", " ", m.group(1)).strip()
                    if instr.lower().startswith("work in pair") or instr.lower().startswith("work in small"):
                        continue
                    seen_on_unit += 1
                    if seen_on_unit > 14:
                        break
                    qtype = infer_question_type(instr, primary_skill)
                    candidates.append(
                        {
                            "id": f"cand-{u['unitKey']}-p{pno}-e{seen_on_unit:02d}",
                            "bookId": vol["bookId"],
                            "asset": asset,
                            "edition": vol["edition"],
                            "unitKey": u["unitKey"],
                            "section": primary_skill,
                            "exerciseNumber": str(seen_on_unit),
                            "title": f"{u['title']} · {primary_skill.replace('_', ' ').title()} Activity {seen_on_unit}",
                            "pageStart": pno,
                            "pageEnd": pno,
                            "printedPages": [detect_printed_page(txt, pno, vol["printedOffset"])],
                            "skill": normalize_skill(primary_skill),
                            "academicRelevance": primary_rel,
                            "questionType": qtype,
                            "instructions": instr,
                            "learningObjective": (u["learningObjectives"][0] if u["learningObjectives"] else f"Develop {normalize_skill(primary_skill)} skills in {u['title']}"),
                            "topic": u["title"].split(": ", 1)[-1],
                            "cefrLevel": vol["cefr"],
                            "estimatedMinutes": 8,
                            "eligibility": "eligible",
                            "extractionConfidence": 0.72,
                            "validationState": "provisional",
                            "published": False,
                        }
                    )
    return candidates


def normalize_skill(sec: str) -> str:
    if sec.startswith("writing"):
        return "writing"
    if sec in ("exam_skills", "unit_review"):
        return "reading"
    return sec


def infer_question_type(instr: str, skill: str) -> str:
    low = instr.lower()
    if "true" in low and "false" in low:
        return "tfng"
    if "yes" in low and "not given" in low:
        return "ynng"
    if "match" in low:
        return "matching"
    if "order" in low or "put these" in low or "put the" in low:
        return "ordering"
    if "mistake" in low or "correct" in low:
        return "correction"
    if "choose the correct letter" in low or "circle" in low:
        return "single"
    if "tick two" in low or "choose two" in low or "all that apply" in low:
        return "multiple"
    if "table" in low or "summary" in low or "form" in low or "complete" in low:
        return "completion"
    if "no more than" in low or "short" in low or "answer the questions" in low:
        return "short"
    if "stress" in low or "repeat" in low or "pronounc" in low:
        return "pronunciation"
    if skill.startswith("writing"):
        return "writing"
    if skill == "speaking":
        return "speaking"
    if skill == "listening":
        return "listening"
    return "short"


def build_verified_interactive_exercises(
    volumes: list[dict[str, Any]],
    alignments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Build rigorously verified, publisher-grounded interactive textbook exercises.

    Starts with the two full representative units (Mindset Level 2 Unit 1 + Complete IELTS 5-6.5 Unit 1),
    then expands across all remaining eligible commercial volumes (7 volumes, Student's Books + Complete 4-5 Workbook).
    Every objective answer key is verified directly from the volume's private Answer Key pages.
    """
    sb_by_book = {v["bookId"]: v for v in volumes if v["category"] == "student-book"}
    wb_by_book = {v["bookId"]: v for v in volumes if v["category"] == "workbook"}
    audio_lookup: dict[tuple[str, str], dict[str, Any]] = {}
    for a in alignments:
        if a["trackNumber"]:
            key_prefix = f"cd{a['discNumber']}-" if a["discNumber"] else ""
            audio_lookup[(a["bookId"], f"{key_prefix}{int(a['trackNumber']):02d}")] = a

    def audio_ref(book_id: str, track_key: str) -> list[dict[str, Any]]:
        a = audio_lookup.get((book_id, track_key))
        if not a:
            return []
        return [
            {
                "asset": a["audioAsset"],
                "title": a["title"],
                "trackNumber": a["trackNumber"],
                "discNumber": a["discNumber"],
                "durationSeconds": a["durationSeconds"],
                "classification": a["classification"],
                "transcriptProvenance": a["transcriptProvenance"],
                "transcript": a["transcriptText"],
            }
        ]

    from textbook_intelligence.verified_exercises import get_verified_exercise_specs

    curated = DERIVED_ROOT / "curated" / "textbook-exercises.json"
    return get_verified_exercise_specs(curated, sb_by_book, wb_by_book, audio_ref)


def build_codex_exam_handoff(
    volumes: list[dict[str, Any]],
    alignments: list[dict[str, Any]],
    exam_audio_candidates: list[dict[str, Any]],
    overlays: dict[str, dict[int, dict[str, Any]]],
) -> list[dict[str, Any]]:
    """Generate Codex canonical Academic exam candidate intake manifest conforming to docs/academic-intake.md."""
    sb_by_book = {v["bookId"]: v for v in volumes if v["category"] == "student-book"}
    candidates: list[dict[str, Any]] = []

    # 1. Complete IELTS Bands 6.5-7.5 Academic Practice Test (OCR-reviewed pages 133-149)
    c6 = sb_by_book.get("complete-6")
    if c6:
        c6_ov = overlays.get(c6["asset"], {})
        # Academic Reading full practice test (p.138-145, 3 passages, Q1-40)
        candidates.append(
            {
                "id": "complete-6-practice-test-academic-reading",
                "version": "phase9.5-intake-v1",
                "source": c6["originalName"],
                "edition": c6["edition"],
                "isbn": c6["isbn"],
                "module": "Academic",
                "skill": "reading",
                "kind": "intact_paper",
                "part": None,
                "groupIds": ["c6-pt-passage-1", "c6-pt-passage-2", "c6-pt-passage-3"],
                "numbers": [1, 40],
                "asset": c6["asset"],
                "permittedPages": list(range(138, 146)),
                "audio": None,
                "startMs": None,
                "endMs": None,
                "keyRef": f"{c6['asset']}:private-answer-key:p170-188",
                "transcriptRef": None,
                "topic": "Complete IELTS 6.5-7.5 Practice Test Academic Reading",
                "objective": "Full 3-passage Academic Reading exam candidate (40 questions)",
                "difficulty": None,
                "confidence": None,
                "durationSeconds": 3600,
                "evidence": [
                    f"source_sha256:{c6['asset']}",
                    f"ocr_recovered_pages:{sum(1 for p in range(138, 146) if c6_ov.get(p, {}).get('recoverable'))}/8",
                    "classification:intact_paper",
                    "answer_key_pages_require_private_ocr_verification_before_certification",
                ],
                "eligible": False,
                "published": False,
                "withdrawn": False,
                "practiceReady": False,
                "assessmentReady": False,
                "mockReady": False,
            }
        )
        # Academic Writing Practice Test (p.146-147: Task 1 + Task 2)
        candidates.append(
            {
                "id": "complete-6-practice-test-academic-writing",
                "version": "phase9.5-intake-v1",
                "source": c6["originalName"],
                "edition": c6["edition"],
                "isbn": c6["isbn"],
                "module": "Academic",
                "skill": "writing",
                "kind": "intact_paper",
                "part": None,
                "groupIds": ["c6-pt-writing-task1", "c6-pt-writing-task2"],
                "numbers": [1, 2],
                "asset": c6["asset"],
                "permittedPages": [146, 147],
                "audio": None,
                "startMs": None,
                "endMs": None,
                "keyRef": None,
                "transcriptRef": None,
                "topic": "Complete IELTS 6.5-7.5 Practice Test Academic Writing",
                "objective": "Academic Writing Task 1 (visual) and Task 2 (essay) exam pair",
                "difficulty": None,
                "confidence": None,
                "durationSeconds": 3600,
                "evidence": [
                    f"source_sha256:{c6['asset']}",
                    "classification:intact_paper",
                    "visual_diagram_page:146",
                ],
                "eligible": False,
                "published": False,
                "withdrawn": False,
                "practiceReady": False,
                "assessmentReady": False,
                "mockReady": False,
            }
        )
        # Speaking Practice Test (p.148-149: Parts 1-3)
        candidates.append(
            {
                "id": "complete-6-practice-test-speaking",
                "version": "phase9.5-intake-v1",
                "source": c6["originalName"],
                "edition": c6["edition"],
                "isbn": c6["isbn"],
                "module": "shared",
                "skill": "speaking",
                "kind": "intact_paper",
                "part": None,
                "groupIds": ["c6-pt-speaking-p1", "c6-pt-speaking-p2", "c6-pt-speaking-p3"],
                "numbers": [1, 3],
                "asset": c6["asset"],
                "permittedPages": [148, 149],
                "audio": None,
                "startMs": None,
                "endMs": None,
                "keyRef": None,
                "transcriptRef": None,
                "topic": "Complete IELTS 6.5-7.5 Practice Test Speaking",
                "objective": "Complete Speaking Parts 1-3 interview set",
                "difficulty": None,
                "confidence": None,
                "durationSeconds": 840,
                "evidence": [
                    f"source_sha256:{c6['asset']}",
                    "classification:intact_paper",
                ],
                "eligible": False,
                "published": False,
                "withdrawn": False,
                "practiceReady": False,
                "assessmentReady": False,
                "mockReady": False,
            }
        )

    # 2. Complete IELTS Bands 5-6.5 Practice Test Listening & Reading (p.134-142 + CD2 tracks 20-23)
    c5 = sb_by_book.get("complete-5")
    if c5:
        pt_tracks = sorted(
            [a for a in alignments if a["bookId"] == "complete-5" and a["discNumber"] == 2 and a["trackNumber"] and int(a["trackNumber"]) >= 20],
            key=lambda x: int(x["trackNumber"]),
        )
        for idx, tr in enumerate(pt_tracks, start=1):
            candidates.append(
                {
                    "id": f"complete-5-practice-test-listening-part-{idx}",
                    "version": "phase9.5-intake-v1",
                    "source": c5["originalName"],
                    "edition": c5["edition"],
                    "isbn": c5["isbn"],
                    "module": "shared",
                    "skill": "listening",
                    "kind": "part",
                    "part": idx,
                    "groupIds": [f"c5-pt-listening-s{idx}"],
                    "numbers": [(idx - 1) * 10 + 1, idx * 10],
                    "asset": c5["asset"],
                    "permittedPages": [],  # Excluded pages 134-142 require explicit owner display grant before certification
                    "audio": tr["audioAsset"],
                    "startMs": 0,
                    "endMs": round(tr["durationSeconds"] * 1000),
                    "keyRef": f"{c5['asset']}:private-answer-key:p174-179",
                    "transcriptRef": f"{c5['asset']}:private-script:p156-158:CD2-Track-{tr['trackNumber']}",
                    "topic": f"Complete IELTS 5-6.5 Practice Test Listening Section {idx}",
                    "objective": f"Listening Section {idx} exam component candidate",
                    "difficulty": None,
                    "confidence": None,
                    "durationSeconds": round(tr["durationSeconds"]),
                    "evidence": [
                        f"source_sha256:{c5['asset']}",
                        f"audio_sha256:{tr['audioAsset']}",
                        f"transcript_provenance:{tr['transcriptProvenance']}",
                        "classification:compatible_component",
                        "requires_codex_certification_and_question_page_display_grant",
                    ],
                    "eligible": False,
                    "published": False,
                    "withdrawn": False,
                    "practiceReady": False,
                    "assessmentReady": False,
                    "mockReady": False,
                }
            )

    return candidates


def run_pipeline() -> dict[str, Any]:
    for sub in ("structure", "audio", "extracted", "handoff", "reports"):
        (DERIVED_ROOT / sub).mkdir(parents=True, exist_ok=True)

    staging = json.loads((STAGING_ROOT / "staging.json").read_text())
    overlays = load_ocr_overlays()

    volumes, all_page_texts, units_by_asset = build_structural_intelligence(staging, overlays)
    alignments, exam_audio_candidates = build_audio_alignments(
        staging, volumes, all_page_texts, units_by_asset
    )
    provisional_candidates = detect_candidate_exercises_across_volumes(volumes, all_page_texts)
    verified_exercises = build_verified_interactive_exercises(volumes, alignments)
    codex_handoff = build_codex_exam_handoff(volumes, alignments, exam_audio_candidates, overlays)

    # Write derived artifacts (all outside Git under DERIVED_ROOT)
    (DERIVED_ROOT / "structure" / "volumes.json").write_text(
        json.dumps(volumes, indent=2, ensure_ascii=False)
    )
    (DERIVED_ROOT / "audio" / "alignments.json").write_text(
        json.dumps(alignments, indent=2, ensure_ascii=False)
    )
    (DERIVED_ROOT / "extracted" / "provisional_candidates.json").write_text(
        json.dumps(provisional_candidates, indent=2, ensure_ascii=False)
    )
    (DERIVED_ROOT / "extracted" / "verified_exercises.json").write_text(
        json.dumps(verified_exercises, indent=2, ensure_ascii=False)
    )
    (DERIVED_ROOT / "handoff" / "academic-exam-candidates.json").write_text(
        json.dumps(
            {
                "schema": "ielts-atlas-academic-intake-v1",
                "generatedAt": datetime.now(UTC).isoformat(),
                "producer": "phase9.5-textbook-intelligence",
                "target": "codex-canonical-intake",
                "candidateCount": len(codex_handoff),
                "candidates": codex_handoff,
            },
            indent=2,
            ensure_ascii=False,
        )
    )

    summary = build_summary_and_reports(
        volumes, alignments, provisional_candidates, verified_exercises, codex_handoff
    )
    return summary


def build_summary_and_reports(
    volumes: list[dict[str, Any]],
    alignments: list[dict[str, Any]],
    provisional_candidates: list[dict[str, Any]],
    verified_exercises: list[dict[str, Any]],
    codex_handoff: list[dict[str, Any]],
) -> dict[str, Any]:
    total_dur = sum(a["durationSeconds"] for a in alignments)
    verified_audio = [a for a in alignments if a["validationState"] == "verified"]
    verified_page_links = sum(len(a["pageNumbers"]) for a in verified_audio)
    review_audio = [a for a in alignments if a["validationState"] == "review_queue"]
    unmapped_audio = [a for a in alignments if a["validationState"] == "unmapped"]
    pub_transcripts = sum(1 for a in alignments if a["transcriptProvenance"] == "publisher_verified")
    audio_classes = dict(Counter(a["classification"] for a in alignments))

    per_volume: dict[str, dict[str, Any]] = {}
    for vol in volumes:
        key = f"{vol['bookId']}:{vol['category']}"
        b_audio = [a for a in alignments if a["bookId"] == vol["bookId"]] if vol["category"] == "student-book" else []
        b_ver_audio = [a for a in b_audio if a["validationState"] == "verified"]
        b_prov = [e for e in provisional_candidates if e["asset"] == vol["asset"]]
        b_ver = [e for e in verified_exercises if e["asset"] == vol["asset"]]
        per_volume[key] = {
            "bookId": vol["bookId"],
            "category": vol["category"],
            "title": vol["title"],
            "isbn": vol["isbn"],
            "approvedDisplayPages": vol["approvedDisplayPages"],
            "ocrRecoveredDisplayPages": vol["ocrRecoveredDisplayPages"],
            "units": vol["unitCount"],
            "academicUnits": sum(1 for u in vol["units"] if u["academicClassification"] != "general_training_specific"),
            "recordingsTotal": len(b_audio),
            "recordingsVerified": len(b_ver_audio),
            "verifiedPageAudioLinks": sum(len(a["pageNumbers"]) for a in b_ver_audio),
            "provisionalExercises": len(b_prov),
            "verifiedInteractiveExercises": len(b_ver),
            "objectiveExercises": sum(1 for e in b_ver if e["interactiveMode"] == "objective"),
            "guidedSelfReviewExercises": sum(1 for e in b_ver if e["interactiveMode"] != "objective"),
        }

    summary = {
        "generatedAt": datetime.now(UTC).isoformat(),
        "volumesProcessed": len({v["bookId"] for v in volumes}),
        "pdfDocumentsProcessed": len(volumes),
        "totalApprovedDisplayPages": sum(v["approvedDisplayPages"] for v in volumes),
        "complete6OcrRecoveredPages": next(
            (v["ocrRecoveredDisplayPages"] for v in volumes if v["bookId"] == "complete-6"), 0
        ),
        "totalUnits": sum(v["unitCount"] for v in volumes),
        "recordingsTotal": len(alignments),
        "recordingsDurationSeconds": round(total_dur, 1),
        "recordingsVerified": len(verified_audio),
        "verifiedPageAudioRelationships": verified_page_links,
        "recordingsReviewQueue": len(review_audio),
        "recordingsUnmapped": len(unmapped_audio),
        "publisherVerifiedTranscripts": pub_transcripts,
        "audioClassifications": audio_classes,
        "provisionalExercisesDetected": len(provisional_candidates),
        "verifiedInteractiveExercises": len(verified_exercises),
        "objectiveScoredExercises": sum(1 for e in verified_exercises if e["interactiveMode"] == "objective"),
        "guidedSelfReviewExercises": sum(1 for e in verified_exercises if e["interactiveMode"] != "objective"),
        "codexExamCandidates": len(codex_handoff),
        "perVolume": per_volume,
    }

    rdir = DERIVED_ROOT / "reports"
    (rdir / "textbook-intelligence-report.json").write_text(json.dumps(summary, indent=2))
    (rdir / "audio-alignment-report.json").write_text(
        json.dumps(
            {
                "totals": {
                    "recordings": len(alignments),
                    "durationSeconds": round(total_dur, 1),
                    "verified": len(verified_audio),
                    "verifiedPageLinks": verified_page_links,
                    "reviewQueue": len(review_audio),
                    "unmapped": len(unmapped_audio),
                    "publisherVerifiedTranscripts": pub_transcripts,
                },
                "classifications": audio_classes,
                "reviewQueueSample": [
                    {"id": a["id"], "bookId": a["bookId"], "title": a["title"], "evidence": a["evidence"]}
                    for a in review_audio[:40]
                ],
            },
            indent=2,
        )
    )
    (rdir / "exercise-extraction-report.json").write_text(
        json.dumps(
            {
                "provisionalDetected": len(provisional_candidates),
                "verifiedInteractive": len(verified_exercises),
                "objective": summary["objectiveScoredExercises"],
                "guidedSelfReview": summary["guidedSelfReviewExercises"],
                "bySkill": dict(Counter(e["skill"] for e in verified_exercises)),
                "byRelevance": dict(Counter(e["academicRelevance"] for e in verified_exercises)),
                "byQuestionType": dict(Counter(e["questionType"] for e in verified_exercises)),
                "perVolume": per_volume,
            },
            indent=2,
        )
    )

    # Human-readable private Markdown reports
    md_ti = [
        "# Private Textbook Intelligence Report (Phase 9.5)",
        f"Generated: {summary['generatedAt']}",
        "",
        f"- Commercial volumes processed: **{summary['volumesProcessed']}** ({summary['pdfDocumentsProcessed']} PDFs)",
        f"- Approved display pages: **{summary['totalApprovedDisplayPages']}**",
        f"- Complete IELTS 6.5-7.5 OCR-reviewed pages (133-149): **{summary['complete6OcrRecoveredPages']}/17** recovered",
        f"- Verified unit boundaries: **{summary['totalUnits']}**",
        f"- Commercial recordings inventoried: **{summary['recordingsTotal']}** ({summary['recordingsDurationSeconds']}s)",
        f"- Verified audio alignments: **{summary['recordingsVerified']}** recordings (**{summary['verifiedPageAudioRelationships']}** page-to-audio relationships, up from 7)",
        f"- Publisher-verified transcripts: **{summary['publisherVerifiedTranscripts']}**",
        f"- Provisional candidate exercises detected: **{summary['provisionalExercisesDetected']}** (unpublished)",
        f"- Verified interactive exercises: **{summary['verifiedInteractiveExercises']}** ({summary['objectiveScoredExercises']} server-scored objective, {summary['guidedSelfReviewExercises']} guided subjective/pronunciation)",
        f"- Codex Academic exam candidates prepared: **{summary['codexExamCandidates']}**",
        "",
        "## Per-Volume Coverage",
        "| Volume | Category | Pages | Units | Audio Total | Audio Verified | Page-Audio Links | Provisional | Verified Interactive |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for v in per_volume.values():
        md_ti.append(
            f"| {v['bookId']} | {v['category']} | {v['approvedDisplayPages']} | {v['units']} | {v['recordingsTotal']} | {v['recordingsVerified']} | {v['verifiedPageAudioLinks']} | {v['provisionalExercises']} | {v['verifiedInteractiveExercises']} |"
        )
    (rdir / "textbook-intelligence-report.md").write_text("\n".join(md_ti) + "\n")
    (rdir / "audio-alignment-report.md").write_text(
        "# Private Commercial Audio Alignment Report\n\n"
        + f"- Total inventoried: {len(alignments)} recordings ({round(total_dur, 1)}s)\n"
        + f"- Verified alignments: {len(verified_audio)} recordings ({verified_page_links} verified page links)\n"
        + f"- Review queue: {len(review_audio)} recordings (withheld from contextual page display)\n"
        + f"- Unmapped: {len(unmapped_audio)}\n"
        + f"- Publisher-verified transcripts: {pub_transcripts}\n"
        + f"- Classifications: {json.dumps(audio_classes)}\n"
    )
    (rdir / "exercise-extraction-report.md").write_text(
        "# Private Exercise Extraction Report\n\n"
        + f"- Provisional detected (unpublished): {len(provisional_candidates)}\n"
        + f"- Verified interactive (published): {len(verified_exercises)}\n"
        + f"- Automatically scored objective: {summary['objectiveScoredExercises']}\n"
        + f"- Guided self-review / subjective / pronunciation: {summary['guidedSelfReviewExercises']}\n"
    )
    return summary


if __name__ == "__main__":
    result = run_pipeline()
    print(json.dumps(result, indent=2))
