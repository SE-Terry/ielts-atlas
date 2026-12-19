"""Owner intake. Only an operator-reviewed manifest can publish an object."""

import json
import os
import re
import stat
import zipfile
from datetime import UTC, datetime
from hashlib import file_digest
from pathlib import Path, PurePosixPath
from tempfile import NamedTemporaryFile

from . import textbook_media as media

AUDIO = {".aac", ".mp3", ".m4a", ".wav", ".ogg", ".flac"}
LIMIT = 512 * 1024**2


def classify(name, books):
    text = re.sub(r"[^a-z0-9]+", " ", name.lower())
    text = re.sub(r"complete (?:ielts )?(?:bands? )?", "complete ", text)
    text = re.sub(r"mindset (?:for )?ielts (?:level )?", "mindset ", text)
    hits = []
    for key, b in books.items():
        label = re.sub(r"[^a-z0-9]+", " ", key)
        if b["isbn"] in text or re.search(rf"\b{label}\b", text):
            hits.append(key)
    if len(hits) == 1:
        return hits[0]
    if not hits and "mindset" in text and "complete" not in text:
        levels = set(re.findall(r"\b(?:level )?([123]|foundation)\b", text))
        if len(levels) == 1:
            return "mindset-" + levels.pop()
    return None


def kind(name):
    title = name.lower().replace("_", " ")
    for label, pattern in [
        ("restricted", r"teacher|answer.?key|instructor"),
        ("preview", r"sample|preview|excerpt"),
        ("workbook", r"work.?book"),
        ("transcript", "transcript"),
        ("supplementary", "supplement"),
        ("student-book", r"student.?s? book"),
    ]:
        if re.search(pattern, title):
            return label
    return "unknown"


def digest(path):
    if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= LIMIT:
        raise ValueError("Expected bounded regular file")
    with path.open("rb") as f:
        return file_digest(f, "sha256").hexdigest()


def members(z):
    entries = z.infolist()
    if len(entries) > 1000 or sum(i.file_size for i in entries) > 2 * 1024**3:
        raise ValueError("Archive too large")
    seen = set()
    for i in entries:
        p = PurePosixPath(i.filename)
        if (
            not p.name
            or p.is_absolute()
            or ".." in p.parts
            or ":" in i.filename
            or "\\" in i.filename
            or i.flag_bits & 1
            or stat.S_ISLNK(i.external_attr >> 16)
            or i.file_size > LIMIT
            or i.file_size > max(1024**2, 200 * i.compress_size)
            or str(p).casefold() in seen
        ):
            raise ValueError("Unsafe archive entry")
        seen.add(str(p).casefold())
    tracks = [
        i
        for i in entries
        if not i.is_dir() and Path(i.filename).suffix.lower() in AUDIO
    ]
    if not tracks:
        raise ValueError("No supported audio tracks")
    if z.testzip() is not None:
        raise ValueError("Archive failed CRC")
    return tracks


def unpack(path, objects):
    with zipfile.ZipFile(path) as z:
        for member in members(z):
            with NamedTemporaryFile(dir=objects) as temp, z.open(member) as stream:
                while data := stream.read(65536):
                    if temp.tell() + len(data) > member.file_size:
                        raise ValueError("Invalid member length")
                    temp.write(data)
                temp.flush()
                src = Path(temp.name)
                target = objects / digest(src)
                if not target.exists():
                    os.link(src, target)
                if digest(target) != target.name:
                    raise ValueError("Stored track hash mismatch")
                yield member.filename, target


def scan(root, books, book=None):
    from .textbooks import save, verify

    if book and book not in books:
        raise ValueError("Unknown book")
    inbox = root / "import"
    objects = root / "objects"
    for d in [inbox, objects, root / "manifests"]:
        if d.is_symlink():
            raise ValueError("Linked storage")
        d.mkdir(mode=0o700, exist_ok=True)
    dest = root / "manifests" / "intake.json"
    if dest.is_symlink():
        raise ValueError("Linked manifest")
    previous = json.loads(dest.read_text()) if dest.exists() else []
    existing = {(x["source"], x.get("sha256")): x for x in previous}
    rows = []
    seen = set()

    def add(src, name, parent=None):
        row = {
            "source": name,
            "status": "RESTRICTED",
            "archive": parent,
            "externalAI": False,
        }
        rows.append(row)
        try:
            h = digest(src)
            target = objects / h
            # Hard-link locally supplied bytes. Never rewrite the owner's original.
            if not target.exists():
                os.link(src, target)
            verify(target, h)
            prior = existing.get((name, h), {})
            volume = prior.get("bookId") or classify(name.split("!")[0], books) or book
            ext = Path(name).suffix.lower()
            row.update(
                id="owner-" + h,
                bookId=volume,
                editionReview="Verify against the title page or track list",
                referenceIsbn=books[volume]["isbn"] if volume else None,
                sha256=h,
                path=str(target),
                bytes=target.stat().st_size,
                acquiredAt=prior.get("acquiredAt", datetime.now(UTC).isoformat()),
                duplicate=h in seen,
            )
            seen.add(h)
            if (
                prior.get("validated")
                and prior.get("status") == "LOCAL_ONLY"
                and prior.get("bookId") == volume
            ):
                if ext != ".zip":
                    row.update(prior, duplicate=row["duplicate"])
                    return
                tracks = [
                    x
                    for x in previous
                    if x.get("archive") == h
                    and x["source"].startswith(name + "!")
                    and x.get("validated")
                ]
                if (
                    tracks
                    and len(tracks) == prior.get("trackCount")
                    and all((objects / t["sha256"]).is_file() for t in tracks)
                ):
                    row.update(prior, duplicate=row["duplicate"])
                    for track in tracks:
                        add(objects / track["sha256"], track["source"], h)
                    return
            if ext == ".zip":
                row.update(category="audio-archive", trackCount=0)
                for filename, track in unpack(target, objects):
                    row["trackCount"] += 1
                    add(track, name + "!" + filename, h)
            elif ext in AUDIO:
                row.update(category="audio", **media.audio(target))
            else:
                row.update(category=kind(name), **media.pdf_info(target))
            row["status"] = (
                "LOCAL_ONLY"
                if volume
                and row["category"] not in ("unknown", "restricted")
                and kind(name) != "restricted"
                else "RESTRICTED"
            )
            row["validated"] = True
            if row["status"] == "RESTRICTED":
                row["review"] = (
                    "Verify volume and category or exclude restricted material"
                )
        except Exception as exc:  # noqa: BLE001 - isolate malformed files and continue the batch
            row.update(
                validated=False,
                issue=type(exc).__name__,
                review="Check format, integrity and access",
            )

    for f in sorted(inbox.rglob("*")):
        if (
            f.is_symlink()
            or f.is_dir()
            or f.suffix.lower() not in AUDIO | {".pdf", ".zip"}
        ):
            continue
        add(f, f.relative_to(inbox).as_posix())
    current = {(r["source"], r.get("sha256")) for r in rows}
    for key, old in existing.items():
        if key not in current:
            rows.append(
                {**old, "status": "RESTRICTED", "review": "Input removed or replaced"}
            )
    save(dest, rows)
    drafts = {}
    for r in rows:
        if r["status"] != "LOCAL_ONLY" or r["category"] == "audio-archive":
            continue
        # No rights are inferred. This draft is never consumed automatically.
        drafts.setdefault(
            r["sha256"],
            {
                "id": r["id"],
                "bookId": r["bookId"],
                "isbn": r["referenceIsbn"],
                "title": Path(r["source"].split("!")[-1]).stem,
                "source": Path(r["source"].split("!")[-1]).name,
                "sha256": r["sha256"],
                "category": "supplementary"
                if r["category"] == "preview"
                else r["category"],
                "reviewer": "",
                "rightsEvidence": "",
                "rightsReviewed": False,
                "allowExtraction": False,
                "studentMaterialOnly": False,
                "allowDisplay": False,
                "contentReviewed": False,
                "displayPages": [],
            },
        )
    save(dest.with_name("review-draft.json"), list(drafts.values()))
    return rows
