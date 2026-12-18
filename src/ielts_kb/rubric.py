"""Layout-aware extraction of the official IELTS band descriptor tables.

The descriptor PDFs are slide decks with one table per page: a band column on the left and
four criterion columns. Plain text extraction interleaves the columns, so this module
reconstructs the tables from coordinates instead of reading order:

* text fragments with positions and bold runs come from poppler's ``pdftohtml -xml``;
* cell boundaries come from the red table rules, detected on the page rendered at the same
  scale (``pdftoppm -r 108`` matches ``pdftohtml``'s 1.5x zoom, so pixels equal coordinates);
* each fragment is assigned to the cell containing its centre, then lines are joined into
  paragraphs by vertical spacing.

No model is involved and no wording is changed. Bold runs are kept because the PDFs state
that bold text marks negative features that limit a rating.

Usage::

    python -m ielts_kb.rubric <asset-root> <out.json> [--overlays <dir>] [--report <validation.json>]
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageDraw

ZOOM = 1.5  # pdftohtml default; pdftoppm -r 108 renders at the same scale (72 * 1.5)

# Source documents (catalogue document ids and asset paths, verified 2026-12-18).
SOURCES = [
    {
        "rubric": "ielts-writing-band-descriptors-2023-05",
        "skill": "writing",
        "document": "07172991764d1d8752ebe1a4513eb6dc8f528a6830460c83bcc9d3f1160d3960",
        "asset": "12/12dc14251f3b0a72393760568d481572e1137ff7c45759abab1c1db57b59bdb1.pdf",
        "pages": {
            3: "task1",
            4: "task1",
            5: "task1",
            7: "task2",
            8: "task2",
            9: "task2",
        },
        "version": "Updated May 2023",
    },
    {
        "rubric": "ielts-speaking-band-descriptors-2025-09",
        "skill": "speaking",
        "document": "b323f64246c0cc41085c4c0960efcc8367d283c15fb1d035ca78dc2ed5c79976",
        "asset": "ea/eab717cea3230c2bc9a0888655518bd8f4fd9ca7f8b2f4bdef231e42229cb6c9.pdf",
        "pages": {2: None, 3: None, 4: None},
        # The PDF carries no "Updated" date; this is its creation date (2025-09-16).
        "version": "PDF created 2025-09-16",
    },
]

CRITERIA = {
    "task achievement": "task_achievement",
    "task response": "task_response",
    "coherence & cohesion": "coherence_cohesion",
    "lexical resource": "lexical_resource",
    "grammatical range & accuracy": "grammatical_range_accuracy",
    "fluency and coherence": "fluency_coherence",
    "grammatical range and accuracy": "grammatical_range_accuracy",
    "pronunciation": "pronunciation",
}
EXPECTED = {
    ("writing", "task1"): [
        "task_achievement",
        "coherence_cohesion",
        "lexical_resource",
        "grammatical_range_accuracy",
    ],
    ("writing", "task2"): [
        "task_response",
        "coherence_cohesion",
        "lexical_resource",
        "grammatical_range_accuracy",
    ],
    ("speaking", None): [
        "fluency_coherence",
        "lexical_resource",
        "grammatical_range_accuracy",
        "pronunciation",
    ],
}


@dataclass
class Fragment:
    top: float
    left: float
    width: float
    height: float
    size: int
    color: str
    runs: list[tuple[str, bool]] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "".join(t for t, _ in self.runs)

    @property
    def cx(self) -> float:
        return self.left + self.width / 2

    @property
    def cy(self) -> float:
        return self.top + self.height / 2


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _walk(node: ET.Element, bold: bool, runs: list[tuple[str, bool]]) -> None:
    """Collect (text, bold) runs from a pdftohtml <text> element and its <b>/<i>/<a> children."""
    b = bold or node.tag == "b"
    if node.text:
        runs.append((node.text, b))
    for child in node:
        _walk(child, b, runs)
        if child.tail:
            runs.append((child.tail, b))


def fragments(pdf: Path, page: int) -> list[Fragment]:
    """Text fragments of one page with coordinates (pdftohtml units) and bold runs."""
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp) / "p"
        subprocess.run(
            [
                "pdftohtml",
                "-xml",
                "-i",
                "-q",
                "-f",
                str(page),
                "-l",
                str(page),
                str(pdf),
                str(base),
            ],
            check=True,
        )
        root = ET.parse(f"{base}.xml").getroot()
    fonts = {
        f.get("id"): (int(f.get("size", "0")), f.get("color", ""))
        for f in root.iter("fontspec")
    }
    out: list[Fragment] = []
    for el in root.iter("text"):
        size, color = fonts.get(el.get("font"), (0, ""))
        frag = Fragment(
            float(el.get("top")),
            float(el.get("left")),
            float(el.get("width")),
            float(el.get("height")),
            size,
            color,
        )

        _walk(el, False, frag.runs)
        if frag.text.strip():
            out.append(frag)
    return out


def render(pdf: Path, page: int, tmp: Path) -> Image.Image:
    with tempfile.TemporaryDirectory(dir=tmp) as d:
        subprocess.run(
            [
                "pdftoppm",
                "-r",
                "108",
                "-f",
                str(page),
                "-l",
                str(page),
                "-singlefile",
                "-png",
                str(pdf),
                f"{d}/page",
            ],
            check=True,
        )
        return Image.open(f"{d}/page.png").convert("RGB")


def _red(p: tuple[int, int, int]) -> bool:
    return p[0] > 170 and p[1] < 100 and p[2] < 120


def _groups(values: list[int], gap: int = 1) -> list[tuple[int, int]]:
    out: list[list[int]] = []
    for v in values:
        if out and v - out[-1][-1] <= gap:
            out[-1].append(v)
        else:
            out.append([v])
    return [(g[0], g[-1]) for g in out]


def rules(
    img: Image.Image, x0: int, x1: int, y0: int, y1: int
) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    """Horizontal and vertical red rules inside the table's bounding box."""
    px = img.load()
    xs = range(x0, x1, 2)
    ys = range(y0, y1, 2)
    h = [y for y in range(y0, y1) if sum(_red(px[x, y]) for x in xs) > 0.85 * len(xs)]
    # Column rules stop at merged rows (band 0) and white header gaps, so a lower threshold.
    v = [x for x in range(x0, x1) if sum(_red(px[x, y]) for y in ys) > 0.6 * len(ys)]
    # Vertical runs may be split by a few white pixels (band digits inside the band column).
    return _groups(h), _groups(v, gap=4)


def table_box(img: Image.Image, header_top: float) -> tuple[int, int, int, int]:
    """Bounding box of the table: from the red header row to the last red rule."""
    px = img.load()
    w, h = img.size
    y = int(header_top)
    while y > 0 and _red(px[w // 2, y - 1]):
        y -= 1
    left = 0
    while left < w and not _red(px[left, y + 5]):
        left += 1
    right = w - 1
    while right > 0 and not _red(px[right, y + 5]):
        right -= 1
    bottom = h - 1
    while bottom > y and not any(_red(px[x, bottom]) for x in range(left, right, 7)):
        bottom -= 1
    return left, y, right + 1, bottom + 1


def paragraphs(frags: list[Fragment]) -> list[list[tuple[str, bool]]]:
    """Join a cell's fragments into paragraphs of (text, bold) runs, in reading order."""
    lines: list[list[Fragment]] = []
    for f in sorted(frags, key=lambda f: (round(f.top), f.left)):
        if lines and abs(lines[-1][0].top - f.top) <= 3:
            lines[-1].append(f)
        else:
            lines.append([f])
    paras: list[list[tuple[str, bool]]] = []
    prev_top = None
    prev_h = 18.0
    for line in lines:
        line.sort(key=lambda f: f.left)
        runs: list[tuple[str, bool]] = []
        for f in line:
            # Separate fragments on one line (e.g. a bold run after regular text) are separate words.
            if runs and not runs[-1][0].endswith(" ") and not f.text.startswith(" "):
                runs.append((" ", runs[-1][1]))
            runs.extend(f.runs)
        top = line[0].top
        if prev_top is None or top - prev_top > 1.6 * prev_h:
            paras.append([])
        elif paras[-1] and not paras[-1][-1][0].endswith((" ", "-", "/")):
            paras[-1].append((" ", paras[-1][-1][1]))
        paras[-1].extend(runs)
        prev_top, prev_h = top, max(f.height for f in line)
    return [_merge(p) for p in paras]


def _merge(runs: list[tuple[str, bool]]) -> list[tuple[str, bool]]:
    out: list[tuple[str, bool]] = []
    for text, bold in runs:
        text = re.sub(r"\s+", " ", text)
        if out and out[-1][1] == bold:
            out[-1] = (out[-1][0] + text, bold)
        elif text:
            out.append((text, bold))
    if out:
        out[0] = (out[0][0].lstrip(), out[0][1])
        out[-1] = (out[-1][0].rstrip(), out[-1][1])
    return [(re.sub(r" {2,}", " ", t), b) for t, b in out if t]


def module_of(text: str) -> str | None:
    if text.startswith("(Academic)"):
        return "academic"
    if text.startswith("(General Training)"):
        return "general_training"
    return None


def extract_page(
    pdf: Path,
    page: int,
    skill: str,
    task: str | None,
    tmp: Path,
    overlay_dir: Path | None,
) -> tuple[list[dict], dict]:
    frags = fragments(pdf, page)
    img = render(pdf, page, tmp)
    title = " ".join(f.text for f in frags if f.size >= 40)
    header = [
        f for f in frags if f.color.lower() == "#ffffff" and f.size in (21, 20, 18, 22)
    ]
    if not header:
        raise ValueError(f"page {page}: no table header found")
    box = table_box(img, min(f.top for f in header))
    h_rules, v_rules = rules(img, box[0], box[2], box[1], box[3])
    # Header row = the red band at the top; body rows start below the first rule after it.
    text_bottom = max(f.top + f.height for f in header)
    # The header is a solid red band: it ends where the last red run that starts above the header text ends.
    header_bottom = max([text_bottom] + [b for a, b in h_rules if a < text_bottom])
    row_edges = (
        [header_bottom]
        + [(a + b) / 2 for a, b in h_rules if a > header_bottom + 2]
        + [box[3]]
    )
    row_edges = sorted({round(e) for e in row_edges})
    # The band column is a solid red block from the table's left edge: its right edge is the first column rule.
    col_edges = [box[0]]
    for a, b in v_rules:
        if a <= box[0] + 5:
            col_edges.append(b + 0.5)
        elif a < box[2] - 5:
            col_edges.append((a + b) / 2)
    col_edges.append(box[2])
    if len(col_edges) != 6:
        raise ValueError(
            f"{skill} page {page}: expected 5 columns, found {len(col_edges) - 1}"
        )

    # Criterion names from the header row, one per column (the first column is "Band Score").
    names = []
    for c in range(1, 5):
        words = " ".join(
            f.text.strip()
            for f in sorted(header, key=lambda f: (f.top, f.left))
            if col_edges[c] <= f.cx < col_edges[c + 1]
        )
        names.append(CRITERIA.get(re.sub(r"\s+", " ", words).strip().lower()))
    expected = EXPECTED[(skill, task)]
    if names != expected:
        raise ValueError(
            f"page {page}: header {names} does not match expected {expected}"
        )

    body = [
        f
        for f in frags
        if f.cy > header_bottom + 2
        and f.cy < row_edges[-1]
        and box[0] <= f.cx <= box[2]
    ]
    bands = [
        f
        for f in body
        if f.color.lower() == "#ffffff"
        and f.text.strip().isdigit()
        and f.cx < col_edges[1]
    ]
    rows = []
    for i in range(len(row_edges) - 1):
        top, bottom = row_edges[i], row_edges[i + 1]
        labels = [int(b.text.strip()) for b in bands if top <= b.cy < bottom]
        if len(labels) == 1:
            rows.append((labels[0], top, bottom))
        elif labels:
            raise ValueError(f"page {page}: row {i} has several band labels {labels}")
    used: set[int] = {id(b) for b in bands}
    records = []
    for band, top, bottom in rows:
        in_row = [f for f in body if top <= f.cy < bottom and id(f) not in used]
        # A fragment crossing a column rule is a merged cell (the band 0 row spans every criterion).
        # A merged row (band 0) has no column rules inside it, whatever the length of its text.
        px = img.load()
        mid = int((top + bottom) / 2)
        merged = not any(
            _red(px[int(e) + d, mid]) for e in col_edges[2:5] for d in (-1, 0, 1)
        )
        spanning = in_row if merged else []
        for c, criterion in enumerate(names, start=1):
            if spanning:
                cell = spanning
                bbox = (col_edges[1], top, col_edges[5], bottom)
            else:
                cell = [f for f in in_row if col_edges[c] <= f.cx < col_edges[c + 1]]
                bbox = (col_edges[c], top, col_edges[c + 1], bottom)
            paras = paragraphs(cell)
            records.append(
                {
                    "skill": skill,
                    "task": task,
                    "criterion": criterion,
                    "band": band,
                    "spansAllCriteria": bool(spanning),
                    "paragraphs": [
                        {
                            "text": "".join(t for t, _ in p),
                            "bold": [t for t, b in p if b and t.strip()],
                            "module": module_of("".join(t for t, _ in p)),
                        }
                        for p in paras
                    ],
                    "page": page,
                    "bbox": [round(v / ZOOM, 1) for v in bbox],
                }
            )
        used.update(id(f) for f in in_row)
    leftover = [f.text for f in body if id(f) not in used]
    if overlay_dir:
        overlay_dir.mkdir(parents=True, exist_ok=True)
        draw = ImageDraw.Draw(img)
        for e in row_edges:
            draw.line([(box[0], e), (box[2], e)], fill=(0, 160, 255), width=2)
        for e in col_edges:
            draw.line([(e, box[1]), (e, box[3])], fill=(0, 160, 255), width=2)
        for band, top, _ in rows:
            draw.text((col_edges[0] + 4, top + 4), f"B{band}", fill=(0, 0, 0))
        img.save(overlay_dir / f"{skill}-{task or 'all'}-p{page}.png")
    return records, {
        "page": page,
        "title": title.strip(),
        "rows": [r[0] for r in rows],
        "columns": names,
        "unassigned": leftover,
    }


def extract(asset_root: Path, overlay_dir: Path | None = None) -> dict:
    out = {
        "extractor": "ielts_kb.rubric/1",
        "tool": "poppler pdftohtml -xml + pdftoppm rule detection",
        "rubrics": [],
    }
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        for src in SOURCES:
            pdf = asset_root / src["asset"]
            pages, records = [], []
            for page, task in src["pages"].items():
                recs, info = extract_page(
                    pdf, page, src["skill"], task, tmp, overlay_dir
                )
                records += recs
                pages.append(info)
            out["rubrics"].append(
                {
                    "rubric": src["rubric"],
                    "skill": src["skill"],
                    "version": src["version"],
                    "document": src["document"],
                    "sourceSha256": sha256(pdf),
                    "assetPath": src["asset"],
                    "pages": pages,
                    "descriptors": records,
                }
            )
    return out


def crosscheck(extracted: dict, asset_root: Path) -> list[dict]:
    """Re-extract every cell independently by region with pdftotext and compare word counts."""

    def words(t: str) -> Counter:
        return Counter(re.findall(r"[A-Za-z0-9]+(?:['’][a-z]+)?", t.lower()))

    out = []
    for r in extracted["rubrics"]:
        pdf = asset_root / r["assetPath"]
        seen_merged: set[tuple] = set()
        for x in r["descriptors"]:
            if x["spansAllCriteria"]:
                if (x["task"], x["band"]) in seen_merged:
                    continue
                seen_merged.add((x["task"], x["band"]))
            x0, y0, x1, y1 = x["bbox"]
            crop = subprocess.run(
                [
                    "pdftotext",
                    "-f",
                    str(x["page"]),
                    "-l",
                    str(x["page"]),
                    "-x",
                    str(int(x0) + 1),
                    "-y",
                    str(int(y0) + 1),
                    "-W",
                    str(int(x1 - x0) - 2),
                    "-H",
                    str(int(y1 - y0) - 2),
                    str(pdf),
                    "-",
                ],
                capture_output=True,
                text=True,
                check=True,
            ).stdout
            a, b = words(" ".join(p["text"] for p in x["paragraphs"])), words(crop)
            out.append(
                {
                    "skill": r["skill"],
                    "task": x["task"],
                    "band": x["band"],
                    "criterion": x["criterion"],
                    "words": sum(a.values()),
                    "onlyInExtraction": dict(a - b),
                    "onlyInCrop": dict(b - a),
                }
            )
    return out


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    overlays = (
        Path(argv[argv.index("--overlays") + 1]) if "--overlays" in argv else None
    )
    root = Path(argv[0])
    result = extract(root, overlays)
    Path(argv[1]).write_text(json.dumps(result, ensure_ascii=False, indent=1))
    if "--report" in argv:
        report = validate(result, crosscheck(result, root), root)
        # The importer checks this exact file against the validated extraction.
        report["extractedFileSha256"] = sha256(Path(argv[1]))
        Path(argv[argv.index("--report") + 1]).write_text(
            json.dumps(report, ensure_ascii=False, indent=1) + "\n"
        )
        print(
            "validation",
            "PASSED" if report["passed"] else "FAILED",
            sum(c["ok"] for c in report["checks"]),
            "/",
            len(report["checks"]),
        )
    for r in result["rubrics"]:
        print(
            r["rubric"],
            len(r["descriptors"]),
            "descriptors;",
            [(p["page"], p["rows"], len(p["unassigned"])) for p in r["pages"]],
        )
    return 0


# Validation ------------------------------------------------------------------------------------

# Cross-check differences inspected on the rendered pages (2026-12-18). Any other difference fails.
REVIEWED_DIFFERENCES = {
    (
        "writing",
        "task2",
        2,
        "task_response",
    ): "'development.' sits on the row rule on page 9; the region crop clips it. Extraction is correct.",
    (
        "writing",
        "task2",
        1,
        "task_response",
    ): "'Any copied rubric must be discounted.' sits on the row rule on page 9; the region crop clips it. Extraction is correct.",
    (
        "speaking",
        None,
        7,
        "fluency_coherence",
    ): "'self-' ends a line; the region crop joins it as 'selfcorrection'. Extraction keeps 'self-correction'.",
}

# Words that only belong to one task's descriptors (used to detect mixed-task contamination).
TASK1_ONLY = [
    "(academic)",
    "(general training)",
    "key features",
    "bullet point",
    "letter",
    "overview",
    "data",
]
TASK2_ONLY = ["prompt", "position", "question/s", "conclusion"]


def validate(
    extracted: dict,
    crosscheck: list[dict] | None = None,
    asset_root: Path | None = None,
) -> dict:
    """Structural and provenance checks. Returns a JSON-safe report without descriptor text."""
    checks: list[dict] = []

    def check(name: str, ok: bool, detail: object = None) -> None:
        checks.append(
            {
                "check": name,
                "ok": bool(ok),
                **({"detail": detail} if detail not in (None, [], {}) else {}),
            }
        )

    summary = []
    for r in extracted["rubrics"]:
        d = r["descriptors"]
        tasks = sorted({x["task"] for x in d}, key=str)
        keys = [(x["task"], x["criterion"], x["band"]) for x in d]
        dupes = sorted({k for k in keys if keys.count(k) > 1}, key=str)
        check(
            f"{r['rubric']}: no duplicate (task, criterion, band)",
            not dupes,
            [list(k) for k in dupes],
        )
        for task in tasks:
            expected = EXPECTED[(r["skill"], task)]
            missing = [
                [task, c, b]
                for c in expected
                for b in range(10)
                if (task, c, b) not in keys
            ]
            check(
                f"{r['rubric']} {task or 'all'}: bands 0-9 present for every criterion",
                not missing,
                missing,
            )
            wrong = sorted(
                {
                    x["criterion"]
                    for x in d
                    if x["task"] == task and x["criterion"] not in expected
                }
            )
            check(
                f"{r['rubric']} {task or 'all'}: only this task's criteria",
                not wrong,
                wrong,
            )
        check(
            f"{r['rubric']}: bands are integers 0-9",
            all(isinstance(x["band"], int) and 0 <= x["band"] <= 9 for x in d),
        )
        empty = [
            [x["task"], x["criterion"], x["band"]]
            for x in d
            if not any(p["text"].strip() for p in x["paragraphs"])
        ]
        # Speaking band 0 and Writing band 0 are merged rows: their text is shared, never empty.
        check(f"{r['rubric']}: no empty descriptor", not empty, empty)
        unassigned = {p["page"]: p["unassigned"] for p in r["pages"] if p["unassigned"]}
        check(
            f"{r['rubric']}: every text fragment inside the tables was assigned to a cell",
            not unassigned,
            unassigned,
        )
        check(
            f"{r['rubric']}: header criteria matched on every page",
            all(
                p["columns"]
                == EXPECTED[
                    (
                        r["skill"],
                        r["descriptors"][0]["task"]
                        if r["skill"] == "speaking"
                        else ("task1" if "Task 1" in p["title"] else "task2"),
                    )
                ]
                for p in r["pages"]
            ),
        )
        if r["skill"] == "writing":
            titles = {p["page"]: p["title"] for p in r["pages"]}
            pages_by_task = {
                t: sorted({x["page"] for x in d if x["task"] == t}) for t in tasks
            }
            check(
                f"{r['rubric']}: page titles agree with task (Task 1 pages say 'Task 1', Task 2 pages say 'Task 2')",
                all(
                    f"Task {t[-1]}" in titles[p]
                    for t, ps in pages_by_task.items()
                    for p in ps
                ),
                {str(p): titles[p] for p in titles},
            )
            leak2 = [
                [x["criterion"], x["band"], w]
                for x in d
                if x["task"] == "task2"
                for w in TASK1_ONLY
                if any(w in p["text"].lower() for p in x["paragraphs"])
            ]
            leak1 = [
                [x["criterion"], x["band"], w]
                for x in d
                if x["task"] == "task1" and x["band"] > 0
                for w in TASK2_ONLY
                if any(w in p["text"].lower() for p in x["paragraphs"])
            ]
            check(
                f"{r['rubric']}: no Task 1 wording in Task 2 descriptors",
                not leak2,
                leak2,
            )
            check(
                f"{r['rubric']}: no Task 2 wording in Task 1 descriptors",
                not leak1,
                leak1,
            )
            mods = [
                [x["criterion"], x["band"]]
                for x in d
                if x["task"] == "task2"
                and any(p["module"] or module_of(p["text"]) for p in x["paragraphs"])
            ]
            check(
                f"{r['rubric']}: Task 2 has no module-specific (Academic/General Training) lines",
                not mods,
                mods,
            )
        else:
            leak = [
                [x["criterion"], x["band"]]
                for x in d
                if any(
                    w in p["text"].lower()
                    for p in x["paragraphs"]
                    for w in ("writing", "essay", "task achievement", "task response")
                )
            ]
            check(
                f"{r['rubric']}: no Writing wording in Speaking descriptors",
                not leak,
                leak,
            )
        prov = [
            [x["task"], x["criterion"], x["band"]]
            for x in d
            if not (x.get("page") and len(x.get("bbox", [])) == 4)
        ]
        check(
            f"{r['rubric']}: every descriptor has page and coordinates", not prov, prov
        )
        if asset_root:
            actual = sha256(asset_root / r["assetPath"])
            check(
                f"{r['rubric']}: source PDF checksum matches",
                actual == r["sourceSha256"],
                {"recorded": r["sourceSha256"][:16], "actual": actual[:16]},
            )
        summary.append(
            {
                "rubric": r["rubric"],
                "skill": r["skill"],
                "version": r["version"],
                "document": r["document"],
                "sourceSha256": r["sourceSha256"],
                "pages": [
                    {"page": p["page"], "bands": p["rows"], "columns": p["columns"]}
                    for p in r["pages"]
                ],
                "descriptors": len(d),
                "paragraphs": sum(len(x["paragraphs"]) for x in d),
                "boldRuns": sum(len(p["bold"]) for x in d for p in x["paragraphs"]),
                "moduleSpecificLines": {
                    "academic": sum(
                        1
                        for x in d
                        for p in x["paragraphs"]
                        if p["module"] == "academic"
                    ),
                    "general_training": sum(
                        1
                        for x in d
                        for p in x["paragraphs"]
                        if p["module"] == "general_training"
                    ),
                },
                "mergedRows": sorted(
                    {
                        (x["task"] or "all") + f" band {x['band']}"
                        for x in d
                        if x["spansAllCriteria"]
                    }
                ),
                "contentSha256": hashlib.sha256(
                    json.dumps(d, sort_keys=True, ensure_ascii=False).encode()
                ).hexdigest(),
            }
        )
    if crosscheck is not None:
        exact = [
            c for c in crosscheck if not c["onlyInExtraction"] and not c["onlyInCrop"]
        ]
        diffs = [c for c in crosscheck if c not in exact]
        unexplained = [
            c
            for c in diffs
            if (c["skill"], c["task"], c["band"], c["criterion"])
            not in REVIEWED_DIFFERENCES
        ]
        check(
            "independent region re-extraction (pdftotext -x -y -W -H per cell) agrees word for word, apart from reviewed differences",
            not unexplained,
            {
                "cells": len(crosscheck),
                "exact": len(exact),
                "words": sum(c["words"] for c in crosscheck),
                "differences": [
                    {
                        **{
                            k: c[k]
                            for k in (
                                "skill",
                                "task",
                                "band",
                                "criterion",
                                "onlyInExtraction",
                                "onlyInCrop",
                            )
                        },
                        "review": REVIEWED_DIFFERENCES.get(
                            (c["skill"], c["task"], c["band"], c["criterion"]),
                            "UNEXPLAINED",
                        ),
                    }
                    for c in diffs
                ],
            },
        )
    return {
        "extractor": extracted["extractor"],
        "tool": extracted["tool"],
        "rubrics": summary,
        "checks": checks,
        "passed": all(c["ok"] for c in checks),
    }


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
