"""Private, rights-reviewed textbook staging. Never publishes or modifies app data."""

import json
import re
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from hashlib import file_digest, sha256
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from uuid import UUID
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
    isbn: str | None
    sections: dict[str, str] = {}
    linkedAudio: dict[str, list[str]] = {}
    ocrHash: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    reviewedScans: list[int] = []
    # Private manifest keyed by page and digest of an individually checked exercise block.
    instructionReviews: dict[str, list[str]] = {}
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
    storageOnly: bool = False
    allowDownload: bool = False
    allowDisplay: bool = False
    studentMaterialOnly: bool
    contentReviewed: bool = False
    displayPages: list[int] = []
    unit: str | None = None
    track: str | None = None
    volumeAudio: bool = False
    intakeAudio: bool = False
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
    editions = json.loads(Path("config/textbook-editions.json").read_text())
    seen = set()
    mappings = set()
    for r in rows:
        if (
            r.id in seen
            or r.bookId not in books
            or not (
                (r.category == "audio" and r.volumeAudio and r.isbn is None)
                or r.isbn == books[r.bookId]["isbn"]
                or r.isbn in editions.get(r.bookId, {}).get(r.category, [])
            )
            or not (
                r.rightsReviewed
                and (r.allowExtraction or r.storageOnly)
                and r.studentMaterialOnly
            )
            or re.search(
                r"teacher|answer[ _-]?key|instructor",
                r.title + " " + r.source,
                re.IGNORECASE,
            )
        ):
            raise ValueError(f"Unapproved, duplicate or mismatched resource {r.id}")
        if r.storageOnly and (
            r.allowDisplay or r.allowExtraction or r.displayPages or r.transcript
        ):
            raise ValueError("Storage only cannot enable processing")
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
    audio = {
        (a.bookId, a.sha256)
        for a in rows
        if a.category == "audio"
        and a.allowDisplay
        and a.contentReviewed
        and (a.volumeAudio or (a.unit and a.track))
    }
    for r in rows:
        if (
            not set(r.reviewedScans) <= set(r.displayPages)
            or any(
                key not in {str(p) for p in r.displayPages}
                for key in (*r.sections, *r.linkedAudio)
            )
            or any(
                (r.bookId, h) not in audio
                for hashes in r.linkedAudio.values()
                for h in hashes
            )
        ):
            raise ValueError("Unapproved navigation or audio reference")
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


def download(url, dest, expected):
    partial = dest.with_suffix(".part")
    if partial.is_symlink():
        raise ValueError("Linked partial")
    for attempt in range(3):
        offset = partial.stat().st_size if partial.exists() else 0
        if offset and digest_matches(partial, expected):
            partial.replace(dest)
            return
        headers = {"Accept-Encoding": "identity"}
        if offset:
            headers["Range"] = f"bytes={offset}-"
        try:
            with httpx.stream(
                "GET",
                url,
                headers=headers,
                timeout=30,
                follow_redirects=False,
                trust_env=False,
            ) as res:
                if (
                    res.status_code in {502, 503, 504}
                    and attempt < 2
                    and "retry-after" not in res.headers
                ):
                    time.sleep(2**attempt)
                    continue
                if res.status_code == 416 and offset and attempt == 0:
                    partial.unlink()
                    continue
                res.raise_for_status()
                if res.status_code == 206:
                    match = re.fullmatch(
                        r"bytes (\d+)-(\d+)/(\d+)", res.headers.get("content-range", "")
                    )
                    if (
                        not match
                        or int(match[1]) != offset
                        or int(match[2]) + 1 != int(match[3])
                    ):
                        raise ValueError("Invalid range")
                elif res.status_code != 200:
                    raise ValueError("Unexpected download status")
                with partial.open("ab" if res.status_code == 206 else "wb") as f:
                    for chunk in res.iter_bytes(65536):
                        if f.tell() + len(chunk) > LIMIT:
                            raise ValueError("File too large")
                        f.write(chunk)
            try:
                verify(partial, expected)
            except ValueError:
                partial.unlink(missing_ok=True)
                raise
            partial.replace(dest)
            return
        except httpx.TransportError:
            if attempt == 2:
                raise
            time.sleep(2**attempt)


def digest_matches(path, expected):
    try:
        verify(path, expected)
    except ValueError:
        return False
    return True


def materialize(root, r, fetch, online):
    path = root / "objects" / r.sha256
    if fetch and not path.exists():
        path.parent.mkdir(mode=0o700, exist_ok=True)
        if r.source.startswith("https://"):
            if not online:
                raise ValueError("Remote acquisition requires --online")
            download(r.source, path, r.sha256)
        else:
            src = root / "inbox" / r.source
            verify(src, r.sha256)
            with src.open("rb") as original, atomic(path) as f:
                for chunk in iter(lambda: original.read(65536), b""):
                    f.write(chunk)
                f.flush()
                verify(Path(f.name), r.sha256)
    verify(path, r.sha256)
    return path


def inspect_media(root, r, path, action, validated_audio=None):
    # Cache only facts about the bytes. Rights and mappings are evaluated on every run.
    # Validation deliberately uses fresh extraction, independent of this cache.
    audio = r.category == "audio"
    if audio and r.intakeAudio:
        # materialize() re-hashes the entire stored recording first. Decode reports
        # are content addressed. Never inherit a grant or mapping from intake.
        if not validated_audio or r.sha256 not in validated_audio:
            raise ValueError("Missing owner audio validation")
        return {
            key: validated_audio[r.sha256][key]
            for key in ("mime", "duration", "codec", "sampleRate", "channels")
        }
    if r.storageOnly:
        return media.audio(path) if audio else media.pdf_info(path)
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
    ready = r.allowDisplay and r.contentReviewed and not r.storageOnly
    if r.category == "audio":
        ready = ready and bool(r.track and r.unit or r.volumeAudio)
    else:
        if any(n < 1 or n > info["pageCount"] for n in r.displayPages):
            raise ValueError("Page outside PDF")
        ready = ready and bool(r.displayPages)
        scans = {}
        if r.ocrHash:
            sidecar = root / "ocr" / (r.sha256 + ".json")
            if sidecar.parent.is_symlink():
                raise ValueError("Linked OCR location")
            verify(sidecar, r.ocrHash)
            scans = TypeAdapter(dict[str, str]).validate_json(sidecar.read_bytes())
        for p in info.get("pages", []):
            if p["page"] in r.displayPages:
                if p["ocrRequired"] and p["page"] in r.reviewedScans:
                    text = scans.get(str(p["page"]), "").strip()
                    if re.search(
                        r"(?im)^\s*(?:answer key|recording scripts?|audio ?scripts?|teacher.s notes)\b",
                        text,
                    ):
                        raise ValueError("Restricted OCR page")
                    if text:
                        p["blocks"] = [
                            {"id": f"ocr-{p['page']}", "kind": "ocr", "text": text}
                        ]
                    p["scanReviewed"] = True
                if ready and r.category == "student-book":
                    reviewed = r.instructionReviews.get(str(p["page"]), [])
                    for block in p["blocks"]:
                        text = block["text"]
                        if (
                            block["kind"] == "restricted"
                            and re.match(r"(?i)^answers\b", text)
                            and not re.search(
                                r"(?i)answer key|suggested answers|model answers|teacher.s notes|scripts?",
                                text,
                            )
                            and sha256(text.encode()).hexdigest() in reviewed
                        ):
                            block.update(kind="instruction", reviewedAsInstruction=True)
                if (p["ocrRequired"] and not p.get("scanReviewed")) or any(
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
        method="ffprobe"
        if r.category == "audio"
        else "pdf-info"
        if r.storageOnly
        else "poppler-bbox-layout",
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
                method="tesseract" if block["kind"] == "ocr" else info["method"],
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
        sections=r.sections if ready else {},
        linkedAudio=r.linkedAudio if ready else {},
        originalName=urlsplit(r.source).path.split("/")[-1],
        acquiredAt=datetime.fromtimestamp(path.stat().st_mtime, UTC).isoformat(),
        publisher=catalog()[r.bookId]["publisher"],
        allowExternalAI=False,
        mime=info["mime"],
        bytes=path.stat().st_size,
        path=str(path),
        extractionPath=str(dest),
        eligible=ready,
        scope="FAMILY_LIBRARY" if ready else "LOCAL_ONLY",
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
    validated_audio = {}
    if any(r.intakeAudio for r in entries):
        intake = root / "manifests" / "folder-intake.json"
        if intake.is_symlink() or intake.parent.is_symlink():
            raise ValueError("Linked intake")
        validated_audio = {
            row["sha256"]: row
            for row in json.loads(intake.read_bytes())
            if row.get("validated")
            and row["category"] == "audio"
            and row["status"] == "LOCAL_ONLY"
        }
    staged = []
    first_error = None
    failures = []
    for r in entries:
        try:
            path = materialize(root, r, action in ("acquire", "rebuild"), online)
            info = inspect_media(root, r, path, action, validated_audio)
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
        except Exception as exc:
            if action not in ("acquire", "rebuild"):
                raise
            if first_error is None:
                first_error = exc
            failures.append(
                {
                    "id": r.id,
                    "error": type(exc).__name__,
                    "http": exc.response.status_code
                    if isinstance(exc, httpx.HTTPStatusError)
                    else None,
                }
            )
    if action in ("acquire", "rebuild"):
        save(root / "failures.json", failures)
        if failures:
            raise first_error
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


@app.command("import")
def import_files(
    root: Path = ROOT,
    book: str | None = None,
    source: Path | None = None,
    dry_run: bool = False,
    intake_id: UUID | None = None,
):
    """Inspect authorized owner files in import/ without publishing anything."""
    from .textbook_folder import scan_folder
    from .textbook_import import scan

    if intake_id:
        if source is None:
            raise ValueError("Admin intake requires a private staging directory")
        if dry_run:
            # Archive members live only for inspection on the private staging disk.
            with TemporaryDirectory(dir=source.parent) as tmp:
                rows = scan_folder(root, source, catalog(), True, intake_id=intake_id.hex, scratch=Path(tmp))
        else:
            rows = scan_folder(root, source, catalog(), False, intake_id=intake_id.hex)
        typer.echo(json.dumps(rows))
        return
    if source or dry_run:
        rows = scan_folder(root, source or root / "import", catalog(), dry_run)
        typer.echo(
            json.dumps(
                rows
                if dry_run
                else {
                    "records": len(rows),
                    "validated": sum(r["validated"] for r in rows),
                    "manifest": "manifests/folder-intake.json",
                }
            )
        )
        return

    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.stat().st_mode & 0o077:
        raise ValueError("Private storage required")
    rows = scan(root, catalog(), book)
    typer.echo(
        json.dumps(
            {
                "records": len(rows),
                "validated": sum(bool(r.get("validated")) for r in rows),
                "manifest": "manifests/intake.json",
            }
        )
    )


@app.command("check")
def check_previews():
    """HEAD the seven public publisher excerpts only. Never fetch the files."""
    from .textbook_inventory import check

    data = check(catalog())
    save(Path("reports/phase6a.1-preview-check.json"), data)
    typer.echo(json.dumps(data))


@app.command("inventory")
def inventory(root: Path = ROOT):
    """Rebuild ignored evidence and file validation reports offline."""
    from .textbook_inventory import inventory as build

    reports = Path("reports")
    probes = []
    for name in ["phase6a.1-discovery.json", "phase6a.1-preview-check.json"]:
        if (reports / name).exists():
            probes.extend(json.loads((reports / name).read_text()))
    data = build(root, catalog(), probes)
    save(reports / "phase6a.1-textbook-acquisition-manifest.json", data)
    save(
        reports / "phase6a.1-file-validation.json",
        {k: v for k, v in data.items() if k not in ("books", "probes")},
    )
    typer.echo(
        json.dumps(
            {
                "volumes": len(data["books"]),
                "originals": len(data["atlasOriginals"]),
                "intake": len(data["intake"]),
            }
        )
    )
