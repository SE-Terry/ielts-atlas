"""Immutable folder intake for the existing textbook object store. No publication."""

import gzip
import json
import re
import shutil
import subprocess
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

import libarchive

from . import textbook_media as media
from .textbook_import import AUDIO, LIMIT, classify, digest, kind
from .textbooks import atomic, save, verify

ARCHIVES = {".zip", ".rar", ".7z", ".tar", ".gz", ".tgz"}
SAFE = (
    ARCHIVES
    | AUDIO
    | {
        ".pdf",
        ".docx",
        ".mp4",
        ".txt",
        ".png",
        ".jpg",
        ".jpeg",
        ".xlsx",
        ".pptx",
        ".srt",
    }
)


def output(*cmd):
    return subprocess.check_output(cmd, timeout=90, stderr=subprocess.PIPE).decode(
        errors="replace"
    )


def identify(path, name, books):
    mime = output("file", "-b", "--mime-type", str(path)).strip()
    ext = Path(name).suffix.lower()
    if mime == "application/pdf":
        category = kind(name)
    elif ext == ".pdf":
        category = "invalid-pdf"
    elif mime.startswith("audio/") or ext in AUDIO:
        category = "audio"
    elif ext == ".docx":
        category = "document"
    elif ext in ARCHIVES:
        category = "archive"
    elif mime == "video/mp4":
        category = "video"
    else:
        category = "unknown"
    if mime == "application/pdf" and category == "unknown":
        category = "supplementary"
    book = classify(name, books)
    return {
        "detectedMime": mime,
        "category": category,
        "bookId": book,
        "series": books[book]["series"] if book else None,
        "confidence": "provisional" if book else "unresolved",
        "evidence": ["path"] if book else [],
        "referenceIsbn": books[book]["isbn"] if book else None,
    }


def children(path, tmp, budget, archive_name):
    if archive_name.lower().endswith(".gz") and not archive_name.lower().endswith(
        ".tar.gz"
    ):
        member = Path(archive_name).stem
        if Path(member).suffix.lower() not in SAFE or budget[0] <= 0:
            raise ValueError("Unsupported gzip member")
        budget[0] -= 1
        with gzip.open(path, "rb") as src, NamedTemporaryFile(dir=tmp) as f:
            while chunk := src.read(65536):
                budget[1] -= len(chunk)
                if budget[1] < 0 or f.tell() + len(chunk) > LIMIT:
                    raise ValueError("Archive size limit")
                f.write(chunk)
            f.flush()
            yield member, Path(f.name)
        return
    with libarchive.file_reader(str(path)) as z:
        seen = set()
        for item in z:
            name = item.pathname
            if not isinstance(name, str):
                raise TypeError("Undecodable name")
            p = PurePosixPath(name)
            budget[0] -= 1
            if (
                budget[0] < 0
                or p.is_absolute()
                or ".." in p.parts
                or ":" in name
                or "\\" in name
                or not p.name
                or item.linkpath
                or str(p).casefold() in seen
            ):
                raise ValueError("Unsafe archive member")
            seen.add(str(p).casefold())
            if item.isdir:
                continue
            if (
                not item.isfile
                or p.suffix.lower() not in SAFE
                or (item.size or 0) > LIMIT
            ):
                raise ValueError("Unsupported archive member")
            with NamedTemporaryFile(dir=tmp) as f:
                for chunk in item.get_blocks():
                    budget[1] -= len(chunk)
                    if budget[1] < 0 or f.tell() + len(chunk) > LIMIT:
                        raise ValueError("Archive size limit")
                    f.write(chunk)
                f.flush()
                if item.size is not None and item.size != f.tell():
                    raise ValueError("Truncated archive")
                yield name, Path(f.name)


def inspect(path, row, books):
    cat = row["category"]
    evidence = ""
    if cat == "audio":
        row.update(media.audio(path))
        tags = json.loads(
            output(
                "ffprobe",
                "-v",
                "error",
                "-protocol_whitelist",
                "file",
                "-show_entries",
                "format=bit_rate:format_tags=title,album,track",
                "-of",
                "json",
                str(path),
            )
        )["format"]
        row.update(tags=tags.get("tags", {}), bitrate=tags.get("bit_rate"))
        evidence = " ".join(row["tags"].values())
    elif row["detectedMime"] == "application/pdf":
        row.update(media.pdf_info(path))
        evidence = (
            row["documentTitle"]
            + " "
            + output("pdftotext", "-l", "5", "-layout", str(path), "-")
        )
        row["openingText"] = len(evidence.strip())
        row["isbns"] = sorted(
            set(re.findall(r"97[89]\d{10}", re.sub(r"[\s-]", "", evidence)))
        )
    elif cat == "invalid-pdf":
        raise ValueError("Invalid PDF signature")
    elif cat == "document":
        with ZipFile(path) as z:
            if (
                len(z.infolist()) > 1500
                or sum(i.file_size for i in z.infolist()) > 128 * 1024**2
                or "word/document.xml" not in z.namelist()
                or z.testzip()
            ):
                raise ValueError("Invalid DOCX")
        row["validationScope"] = "package and CRC"
    elif cat == "video":
        row["video"] = json.loads(
            output(
                "ffprobe",
                "-v",
                "error",
                "-protocol_whitelist",
                "file",
                "-format_whitelist",
                "mov",
                "-show_entries",
                "stream=codec_name,codec_type:format=duration",
                "-of",
                "json",
                str(path),
            )
        )
        row["validationScope"] = "stream metadata"
    elif cat != "archive":
        raise ValueError("Unsupported resource")
    label = classify(evidence, books)
    if label:
        if row["bookId"] and row["bookId"] != label:
            row.update(
                confidence="conflict", review="Check internal title against folder"
            )
        else:
            row.update(
                bookId=label,
                series=books[label]["series"],
                confidence="supported" if row["bookId"] else "provisional",
            )
            row["evidence"].append("embedded metadata or opening pages")


def scan_folder(root, source, books, dry, *, intake_id=None, scratch=None):
    if not source.is_absolute() or not source.is_dir():
        raise ValueError("Expected absolute, readable owner folder")
    source = source.resolve()
    if root.resolve().is_relative_to(source):
        raise ValueError("Output inside source")
    objects = root / "objects"
    manifests = root / "manifests"
    if intake_id and not re.fullmatch(r"[a-f0-9]{32}", intake_id):
        raise ValueError("Invalid job identifier")
    target = manifests / (f"admin-{intake_id}.json" if intake_id else "folder-intake.json")
    if any(p.is_symlink() for p in (root, objects, manifests, target)):
        raise ValueError("Linked storage")
    if not dry:
        for d in (root, objects, manifests):
            d.mkdir(parents=True, exist_ok=True, mode=0o700)
        if root.stat().st_mode & 0o077:
            raise ValueError("Private storage required")
    previous = json.loads(target.read_bytes()) if target.exists() else []
    checkpoint = target.with_suffix(".partial")
    if checkpoint.is_symlink():
        raise ValueError("Linked checkpoint")
    if checkpoint.exists() and not dry:
        previous.extend(json.loads(checkpoint.read_bytes()))
    old = {(r["source"], r.get("sha256")): r for r in previous}
    rows = []
    seen = {}

    def add(path, name, depth=0, parent=None, budget=None):
        row = {
            "source": name,
            "archive": parent,
            "originalName": Path(name.split("!")[-1]).name,
            "status": "RESTRICTED",
            "externalAI": False,
            "validated": False,
        }
        rows.append(row)
        try:
            if path.is_symlink() or not path.is_file():
                raise ValueError("Nonregular input")
            row["bytes"] = path.stat().st_size
            sha = digest(path)
            row.update(
                sha256=sha,
                id="owner-" + sha,
                duplicateOf=seen.get(sha),
                **identify(path, name, books),
            )
            seen.setdefault(sha, name)
            if dry and scratch is None:
                return
            dest = path
            if not dry:
                dest = objects / sha
                if dest.is_symlink():
                    raise ValueError("Linked object")
                if not dest.exists():
                    with atomic(dest) as tmp, path.open("rb") as src:
                        shutil.copyfileobj(src, tmp, 1024 * 1024)
                        tmp.flush()
                        verify(Path(tmp.name), sha)
                verify(dest, sha)
                row.update(
                    path=str(dest),
                    acquiredAt=datetime.fromtimestamp(
                        dest.stat().st_mtime, UTC
                    ).isoformat(),
                )
                prior = old.get((name, sha))
                if (
                    prior
                    and prior["validated"]
                    and row["category"] != "archive"
                    and not prior.get("review")
                ):
                    row.update(prior, duplicateOf=row["duplicateOf"])
                    return
            if row["category"] == "archive":
                if budget is None:
                    budget = [1500, min(2**31, max(1024**2, row["bytes"] * 200))]
                if depth >= 3:
                    raise ValueError("Archive depth limit")
                start = len(rows)
                try:
                    for member, child in children(
                        dest, scratch if dry else objects, budget, row["originalName"]
                    ):
                        add(child, name + "!" + member, depth + 1, sha, budget)
                    if len(rows) == start:
                        raise ValueError("Empty archive")
                except Exception:
                    for item in rows[start:]:
                        item.update(status="RESTRICTED", review="Archive rejected")
                    raise
            inspect(dest, row, books)
            row["validated"] = True
            if (
                row["bookId"]
                and row["category"] not in ("restricted", "unknown")
                and not row.get("review")
                and kind(name) != "restricted"
            ):
                row["status"] = "LOCAL_ONLY"
        except Exception as e:  # noqa: BLE001 - isolate malformed inputs
            row.update(issue=type(e).__name__, review=str(e)[:240])

    for path in sorted(source.rglob("*")):
        if path.is_symlink() or not path.is_dir():
            add(path, str(path))
            if not dry and len(rows) % 50 == 0:
                save(target.with_suffix(".partial"), rows)
    if not dry:
        save(target, rows)
        target.with_suffix(".partial").unlink(missing_ok=True)
    return rows
