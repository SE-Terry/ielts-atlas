"""Private inventory of the publisher's examiner-marked Academic Writing samples (Cambridge IELTS 3, 19 and 21).

Writes one JSON file outside the repository and nothing else: no database, no network, no search index.
The whole set is held out of runtime retrieval, for three reasons:

- the candidate essays in books 19 and 21 come from character recognition of handwriting, so a
  misread letter would look like the candidate's own spelling mistake to an examiner model;
- book 3 was marked under an earlier version of the public criteria;
- a set the assessor never sees is what a later accuracy measurement needs.

Only overall bands are published. No criterion scores exist in these books, and none are inferred.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

HEADER = re.compile(r"(?:TES)?T?\s*([1-4]),\s*WRITING\s+TASK\s+([12])")
BAND = re.compile(r"Band\s+(\d(?:\s*\.\s*[05])?)(?:\s+score)?", re.IGNORECASE)
COMMENT = re.compile(r"Here is the examiner['’`]?s comment[:.]?", re.IGNORECASE)
FOOTER = re.compile(r"^\s*(?:\d{1,3}|(?:\d{1,3}\s+)?(?:Model and s|S)ample (?:answers for writing tasks|Writing answers).*)\s*$", re.IGNORECASE)


def tidy(text: str) -> str:
    """Drop page markers, running footers and column padding; keep the wording as it is."""
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.replace("\r", "").split("\n")]
    lines = [line for line in lines if not line.startswith("<<<PAGE") and not FOOTER.match(line)]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip(" .\n")


def split_sample(text: str, comment_first: bool) -> tuple[str, str]:
    """Return (essay, comment). Book 3 prints the comment above the essay, with a blank line between."""
    if comment_first:
        comment, _, essay = text.strip().partition("\n\n")
        return tidy(essay), tidy(comment)
    essay, comment = COMMENT.split(text, maxsplit=1)
    return tidy(re.sub(r"^\s*score\.?", "", essay, flags=re.IGNORECASE)), tidy(comment)


def entry(book: int, test: int, task: int, band: float, essay: str, comment: str, essay_origin: str) -> dict:
    return {
        "id": f"cam{book}-ac-t{test}-w{task}",
        "source": f"cambridge-{book}",
        "module": "Academic",
        "test": test,
        "task": f"task{task}",
        "overallBand": band,
        "criterionScores": None,
        "essay": essay,
        "examinerComment": comment,
        "essayOrigin": essay_origin,
        "essayManuallyVerified": False,
        "markingStandard": "earlier public criteria" if book == 3 else "current public criteria",
        "use": "held_out",
        "localOnly": True,
    }


def samples(book: int, text: str, essay_origin: str) -> list[dict]:
    out = []
    comment_first = book == 3
    for block in re.split(r"(?=(?:TES)?T?\s*[1-4AB],\s*WRITING\s+TASK\s+[12])", text):
        head = HEADER.search(block)
        if not head or (comment_first and re.search("GENERAL TRAINING|MODEL ANSWER", block[:240].upper())):
            continue
        band = BAND.search(block)
        mark = COMMENT.search(block)
        if not band or not mark:
            continue
        body = re.split(r"Sample answer sheets|Acknowledgements|TEST\s+[AB]\b", block)[0]
        essay, comment = split_sample(body[mark.end() :] if comment_first else body[band.end() :], comment_first)
        if len(essay.split()) < 100 or len(comment.split()) < 20:
            raise ValueError(f"Incomplete sample: book {book} test {head[1]} task {head[2]}")
        score = float(re.sub(r"\s", "", band[1]))
        out.append(entry(book, int(head[1]), int(head[2]), score, essay, comment, essay_origin))
    return out


def collect(cam19_pages: Path, cam_text: Path) -> list[dict]:
    text19 = "\n".join((cam19_pages / f"p{n}.txt").read_text() for n in range(127, 138))
    text21 = next(cam_text.glob("72086a310191*.txt")).read_text(errors="ignore")
    text3 = next(cam_text.glob("2f04511aa095*.txt")).read_text(errors="ignore")
    text21 = text21[max(0, text21.find("EST 1, WRITING")) :]
    text3 = text3[max(0, text3.find("T 1, WRITING TASK 1")) :]
    found = samples(19, text19, "ocr") + samples(21, text21, "embedded_ocr_layer") + samples(3, text3, "typeset_text")
    ids = [s["id"] for s in found]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate sample ids")
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cam19-pages", type=Path, required=True)
    parser.add_argument("--cam-text", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    found = collect(args.cam19_pages, args.cam_text)
    args.out.write_text(json.dumps(found, indent=2, ensure_ascii=False))
    args.out.chmod(0o600)
    print(json.dumps({"samples": len(found), "bands": sorted(s["overallBand"] for s in found)}))


if __name__ == "__main__":
    main()
