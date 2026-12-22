"""Normalize only exact 10C Reading sentence offsets, outside the frozen package."""

import hashlib
import re


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize_exact(record, raw_passage, version):
    """Return a delta or None. Positions are Unicode code points in passage.strip()."""
    pos = record["passagePosition"]
    ref = record["sourceEvidenceRef"]
    if (
        record["resourceVersion"] != version
        or pos["verificationMethod"] != "exact_substring_match"
    ):
        raise ValueError("Wrong version or method")
    passage = raw_passage.strip()
    paragraphs = [s for s in re.split(r"\n\s*\n", passage) if s.strip()]
    if len(paragraphs) <= 2:
        paragraphs = [s for s in passage.split("\n") if len(s.strip()) > 40]
    index, sentence = pos["paragraphIndex"], pos["sentenceIndex"]
    if not 0 <= index < len(paragraphs) or sentence < 0:
        raise ValueError("Invalid paragraph or sentence")
    cursor = 0
    for paragraph in paragraphs[: index + 1]:
        base = passage.index(paragraph, cursor)
        cursor = base + len(paragraph)
    matches = [
        m
        for m in re.finditer(r"[^.!?]+(?:[.!?]+|$)", paragraph.strip())
        if m[0].strip()
    ]
    match = matches[sentence]
    original = [base + match.start(), base + match.end()]
    if original != [pos["charStart"], pos["charEnd"]]:
        raise ValueError("Unexpected or already normalized span")
    shift = len(paragraph) - len(paragraph.lstrip())
    start, end = (offset + shift for offset in original)
    text = passage[start:end].strip()
    if not (0 <= start < end <= len(passage) and text[:320] == ref["excerpt"]):
        raise ValueError("Source excerpt mismatch")
    answers = [record["correctAnswer"], *record["acceptedAlternatives"]]
    terms = [re.sub(r"[()]", "", a).strip().lower() for a in answers]
    if not any(
        len(t) >= 2 and re.search(r"\b" + re.escape(t) + r"\b", text.lower())
        for t in terms
    ):
        raise ValueError("Missing accepted term")
    if not shift:
        return None
    return {
        "canonicalResourceId": record["canonicalResourceId"],
        "sectionId": ref["sectionId"],
        "rawPassageSha256": sha(raw_passage),
        "excerptSha256": sha(ref["excerpt"]),
        "before": original,
        "after": [start, end],
    }
