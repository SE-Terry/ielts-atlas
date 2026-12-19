"""Private, rights-reviewed textbook staging. Never publishes or modifies app data."""

import json
import re
from contextlib import contextmanager
from datetime import UTC, datetime
from hashlib import file_digest, sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Literal
from urllib.parse import urlsplit

import httpx
import typer
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from . import textbook_media as media

app = typer.Typer(pretty_exceptions_show_locals=False)
ROOT = Path("/mnt/data/ielts-atlas/textbooks")
LIMIT = 512 * 1024**2


class Entry(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        hide_input_in_errors=True,
        strict=True,
        str_strip_whitespace=True,
        str_min_length=1,
    )
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,95}$")
    bookId: str
    isbn: str
    title: str
    category: Literal[
        "student-book", "workbook", "audio", "transcript", "supplementary"
    ]
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    source: str
    rightsEvidence: str = Field(min_length=8)
    reviewer: str
    rightsReviewed: bool
    allowExtraction: bool
    allowDownload: bool = False
    allowDisplay: bool = False
    studentMaterialOnly: bool
    contentReviewed: bool = False
    displayPages: list[int] = []
    unit: str | None = None
    track: str | None = None
    transcript: str | None = None
    transcriptApproved: bool = False


def catalog():
    rows = json.loads(Path("config/textbooks.json").read_text())
    return {r["id"]: r for r in rows}


def manifest(root: Path):
    path = root / "manifest.json"
    rows = (
        TypeAdapter(list[Entry]).validate_json(path.read_bytes())
        if path.exists()
        else []
    )
    books = catalog()
    seen = set()
    mappings = set()
    for r in rows:
        if (
            r.id in seen
            or r.bookId not in books
            or books[r.bookId]["isbn"] != r.isbn
            or not (r.rightsReviewed and r.allowExtraction and r.studentMaterialOnly)
            or re.search(
                r"teacher|answer[ _-]?key|instructor",
                r.title + " " + r.source,
                re.IGNORECASE,
            )
        ):
            raise ValueError(f"Unapproved, duplicate or mismatched resource {r.id}")
        seen.add(r.id)
        if r.source.startswith("https://"):
            url = urlsplit(r.source)
            if (
                url.netloc not in ("assets.cambridge.org", "www.cambridge.org")
                or url.query
                or url.fragment
                or not r.allowDownload
            ):
                raise ValueError("Expected a reviewed direct publisher URL")
        elif Path(r.source).name != r.source or r.source in (".", ".."):
            raise ValueError("Use an inbox filename")
        if r.category == "audio":
            if r.track and r.unit:
                key = (r.bookId, r.unit, r.track)
                if key in mappings:
                    raise ValueError("Duplicate track mapping")
                mappings.add(key)
            if r.displayPages or (r.transcript and not r.transcriptApproved):
                raise ValueError("Invalid track approval")
        elif (
            r.track
            or r.transcript
            or r.transcriptApproved
            or len(set(r.displayPages)) != len(r.displayPages)
        ):
            raise ValueError("Invalid page approval")
    return rows


@contextmanager
def atomic(dest):
    dest.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with NamedTemporaryFile(dir=dest.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            yield f
            f.close()
            tmp.replace(dest)
        finally:
            tmp.unlink(missing_ok=True)


def save(dest, data):
    with atomic(dest) as f:
        f.write(
            json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False).encode()
            + b"\n"
        )


def verify(path, expected):
    if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= LIMIT:
        raise ValueError("Missing or invalid cached object")
    with path.open("rb") as f:
        if file_digest(f, "sha256").hexdigest() != expected:
            raise ValueError("SHA-256 mismatch")


def chunks(root, r, online):
    if r.source.startswith("https://"):
        if not online:
            raise ValueError("Remote acquisition requires --online")
        with httpx.stream(
            "GET", r.source, timeout=30, follow_redirects=False, trust_env=False
        ) as res:
            res.raise_for_status()
            yield from res.iter_bytes(65536)
    else:
        src = root / "inbox" / r.source
        if src.is_symlink() or not src.is_file():
            raise ValueError("Expected regular file in inbox")
        with src.open("rb") as f:
            yield from iter(lambda: f.read(65536), b"")


def materialize(root, r, fetch, online):
    path = root / "objects" / r.sha256
    if fetch and not path.exists():
        with atomic(path) as f:
            for chunk in chunks(root, r, online):
                if f.tell() + len(chunk) > LIMIT:
                    raise ValueError("File too large")
                f.write(chunk)
            f.flush()
            verify(Path(f.name), r.sha256)
    verify(path, r.sha256)
    return path


def inspect_media(root, r, path, action):
    # Cache only facts about the bytes. Rights and mappings are evaluated on every run.
    # Validation deliberately uses fresh extraction, independent of this cache.
    audio = r.category == "audio"
    cache = root / "extracted" / f".{r.sha256}-{'audio' if audio else 'pdf'}-v3.json"
    if action == "rebuild" and cache.is_file() and not cache.is_symlink():
        try:
            cached = json.loads(cache.read_bytes())
            data = cached["data"]
            if cached["digest"] == sha256(json.dumps(data).encode()).hexdigest():
                return data
        except (KeyError, ValueError, TypeError):
            pass
    info = media.audio(path) if audio else media.pdf_info(path)
    if action in ("inspect", "acquire"):
        return info
    if not audio:
        info["pages"] = media.pdf_pages(path, info["pageCount"])
    if action != "validate":
        save(
            cache,
            {"data": info, "digest": sha256(json.dumps(info).encode()).hexdigest()},
        )
    return info


def record(root, r, path, info):
    ready = r.allowDisplay and r.contentReviewed
    if r.category == "audio":
        ready = ready and bool(r.track and r.unit)
    else:
        if any(n < 1 or n > info["pageCount"] for n in r.displayPages):
            raise ValueError("Page outside PDF")
        ready = ready and bool(r.displayPages)
        for p in info["pages"]:
            if p["page"] in r.displayPages:
                if p["ocrRequired"] or any(
                    b["kind"] == "restricted" for b in p["blocks"]
                ):
                    raise ValueError("Sparse or restricted display page")
                p["reviewRequired"] = not ready
    info.update(
        reviewRequired=not ready,
        sha256=r.sha256,
        bookId=r.bookId,
        isbn=r.isbn,
        allowExtraction=r.allowExtraction,
        allowExternalAI=False,
        method="ffprobe" if r.category == "audio" else "poppler-bbox-layout",
    )
    for page in info.get("pages", []):
        for block in page["blocks"]:
            block.update(
                displayEligible=not page["reviewRequired"],
                page=page["page"],
                sourceHash=r.sha256,
                bookId=r.bookId,
                isbn=r.isbn,
                allowExternalAI=False,
                method=info["method"],
            )
    dest = root / "extracted" / f"{r.id}.json"
    row = r.model_dump(
        include={
            "id",
            "bookId",
            "category",
            "title",
            "source",
            "sha256",
            "rightsEvidence",
            "unit",
            "track",
        },
        exclude_none=True,
    )
    if ready and r.transcript and r.transcriptApproved:
        row["transcript"] = r.transcript
    row.update(
        isbn=r.isbn,
        originalName=urlsplit(r.source).path.split("/")[-1],
        acquiredAt=datetime.fromtimestamp(path.stat().st_mtime, UTC).isoformat(),
        publisher=catalog()[r.bookId]["publisher"],
        allowExternalAI=False,
        mime=info["mime"],
        bytes=path.stat().st_size,
        path=str(path),
        extractionPath=str(dest),
        eligible=ready,
        reviewRequired=not ready,
        displayPages=r.displayPages if ready else [],
    )
    return row, dest


def run(root, action, online=False):
    root = root.resolve()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.stat().st_mode & 0o077:
        raise ValueError("Private root required (chmod 700)")
    for folder in ("objects", "extracted", "inbox", "manifest.json", "staging.json"):
        if (root / folder).is_symlink():
            raise ValueError(
                "Private storage cannot contain linked directories or manifests"
            )
    stage = root / "staging.json"
    if action in ("acquire", "extract", "rebuild"):
        save(stage, [])
    entries = manifest(root)
    staged = []
    for r in entries:
        path = materialize(root, r, action in ("acquire", "rebuild"), online)
        info = inspect_media(root, r, path, action)
        if action in ("inspect", "acquire"):
            typer.echo(json.dumps(dict(id=r.id, **info)))
            continue
        row, dest = record(root, r, path, info)
        if action == "validate":
            if json.loads(dest.read_text()) != info:
                raise ValueError("Stale extraction")
        else:
            save(dest, info)
        staged.append(row)
    if action == "validate":
        if json.loads(stage.read_text()) != staged:
            raise ValueError("Stale staging manifest")
    elif action in ("extract", "rebuild"):
        save(stage, staged)
    typer.echo(
        json.dumps(
            {
                "action": action,
                "resources": len(entries),
                "eligible": sum(x["eligible"] for x in staged),
            }
        )
    )


@app.command()
def discover():
    """List verified reference editions without following download links."""
    typer.echo(json.dumps(list(catalog().values()), ensure_ascii=False, indent=2))


@app.command()
def status(root: Path = ROOT):
    """Count configured resources and cached files without fetching."""
    entries = manifest(root)
    typer.echo(
        json.dumps(
            {
                "books": len(catalog()),
                "resources": len(entries),
                "cached": sum((root / "objects" / r.sha256).is_file() for r in entries),
                "staged": (root / "staging.json").exists(),
            }
        )
    )


@app.command()
def acquire(root: Path = ROOT, online: bool = False):
    """Copy approved objects and invalidate previous staging."""
    run(root, "acquire", online)


@app.command()
def inspect(root: Path = ROOT):
    """Check cached hashes and report media metadata."""
    run(root, "inspect")


@app.command()
def extract(root: Path = ROOT):
    """Produce private extraction and staging files from cache."""
    run(root, "extract")


@app.command()
def validate(root: Path = ROOT):
    """Recompute and compare staging and extraction without downloading."""
    run(root, "validate")


@app.command()
def rebuild(root: Path = ROOT, online: bool = False):
    """Incrementally stage the manifest. Run validate before publication."""
    run(root, "rebuild", online)
