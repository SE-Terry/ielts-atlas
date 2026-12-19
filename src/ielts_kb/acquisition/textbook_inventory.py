"""Private inventory from acquisition evidence, never a publication decision."""

import json
from datetime import UTC, datetime
from pathlib import Path

import httpx

from . import textbook_media as media
from .textbook_import import digest

ARTICLES = {
    "complete": "https://onthiielts.com.vn/complete-ielts/",
    "mindset": "https://onthiielts.com.vn/tron-bo-mindset-for-ielts/",
}


def check(books):
    results = []
    for b in books.values():
        url = b["preview"]
        if not url.startswith("https://assets.cambridge.org/"):
            raise ValueError("Expected a publisher preview")
        r = {
            "book": b["id"],
            "kind": "excerpt",
            "url": url,
            "at": datetime.now(UTC).isoformat(),
        }
        try:
            res = httpx.head(url, timeout=15, follow_redirects=False)
            r.update(status=res.status_code, mime=res.headers.get("content-type"))
        except httpx.HTTPError as e:
            r["error"] = type(e).__name__
        results.append(r)
    return results


def inventory(root: Path, books, probes):
    def load(p):
        return json.loads(p.read_text()) if p.is_file() else []

    originals = []
    for f in sorted((root / "original").glob("*")):
        if f.suffix.lower() not in (".mp3", ".pdf"):
            continue
        h = digest(f)
        links = list((root / "attachments" / h[:2]).glob(h + ".*"))
        meta = media.pdf_info(f) if f.suffix == ".pdf" else media.audio(f)
        originals.append(
            {
                "name": f.name,
                "path": str(f),
                "sha256": h,
                "bytes": f.stat().st_size,
                "createdOrModified": datetime.fromtimestamp(
                    f.stat().st_mtime, UTC
                ).isoformat(),
                "sameInode": any(p.samefile(f) for p in links),
                "source": "IELTS Atlas",
                "validated": True,
                **meta,
            }
        )
    intake = load(root / "manifests" / "intake.json")
    stage = load(root / "staging.json")
    volumes = []
    for key, b in books.items():
        series = key.split("-")[0]
        evidence = [
            r
            for r in probes
            if r["book"] in (key, series)
            and (
                r["kind"] != "bundle"
                or "trọn bộ" in r["label"]
                or key == "complete-" + r["label"].split("Band")[-1].lstrip("s ")[:1]
            )
        ]
        files = [r for r in intake if r.get("bookId") == key]
        approved = [r for r in stage if r["bookId"] == key]
        resources = []
        for category in [
            "student-book",
            "audio",
            "workbook",
            "transcript",
            "answer-key",
            "supplementary",
            "preview",
        ]:
            matches = [r for r in files + approved if r.get("category") == category]
            resources.append(
                {
                    "id": key + "-" + category,
                    "category": category,
                    "source": b["preview"]
                    if category == "preview"
                    else ARTICLES[series]
                    if category in ("student-book", "audio")
                    else b["url"],
                    "isbn": b["previewIsbn"] if category == "preview" else b["isbn"],
                    "status": "inspect-local-records"
                    if matches
                    else "external-preview-only"
                    if category == "preview"
                    else "excluded"
                    if category == "answer-key"
                    else "no-authorized-source",
                    "files": matches,
                }
            )
        volumes.append(
            {
                "bookId": key,
                "isbn": b["isbn"],
                "edition": b["edition"],
                "title": b["title"],
                "publisher": b["publisher"],
                "evidence": evidence,
                "resources": resources,
                "missing": [
                    r["category"]
                    for r in resources
                    if r["status"] == "no-authorized-source"
                ],
            }
        )
    return {
        "books": volumes,
        "atlasOriginals": originals,
        "intake": intake,
        "staging": stage,
        "externalAI": False,
        "probes": probes,
        "failures": load(root / "failures.json"),
    }
