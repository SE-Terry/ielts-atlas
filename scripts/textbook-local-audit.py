"""Read-only candidate scan. Redirect JSON to private storage, never to Git."""

import hashlib
import json
import re
import subprocess
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from pypdf.errors import PyPdfError

from ielts_kb.acquisition.textbook_import import AUDIO
from ielts_kb.acquisition.textbook_media import audio, pdf_info

PROJECT = Path.home() / "Project" / "ielts-atlas"
ROOTS = [PROJECT / d for d in ("Legacy MsG", "data", "exports")] + [
    Path("/mnt/data/ielts-atlas/textbooks")
]
MEDIA = AUDIO | {".pdf", ".mpeg", ".zip", ".mp4"}
SERIES = re.compile(
    r"complete[\W_]*ielts|mindset[\W_]*(?:for[\W_]*)?ielts", re.IGNORECASE
)


def probe(path):
    return subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-show_entries",
            "format_tags=artist,title,album:stream_tags=title",
            str(path),
        ],
        timeout=30,
        stderr=subprocess.PIPE,
    ).decode(errors="replace")


def inspect(path, isbns):
    info = {}
    evidence = ""
    try:
        if path.suffix.lower() == ".pdf":
            text = subprocess.check_output(
                ["pdftotext", "-f", "1", "-l", "4", "-layout", str(path), "-"],
                timeout=45,
                stderr=subprocess.PIPE,
            ).decode(errors="replace")
            evidence += " " + text
            info["hasOpeningText"] = bool(text.strip())
            info.update(pdf_info(path))
            evidence += " " + info.pop("documentTitle")
        elif path.suffix.lower() == ".zip":
            with ZipFile(path) as archive:
                evidence += " " + " ".join(archive.namelist())
                info["members"] = len(archive.infolist())
        else:
            evidence += " " + probe(path)
            if path.suffix.lower() != ".mp4":
                info.update(audio(path))
            else:
                info["videoMetadataOnly"] = True
    except (
        BadZipFile,
        PyPdfError,
        ValueError,
        OSError,
        subprocess.SubprocessError,
        RuntimeError,
    ) as error:
        info["review"] = type(error).__name__
    info["isbnHits"] = sorted(i for i in isbns if i in re.sub(r"[\s-]", "", evidence))
    info["seriesHit"] = bool(SERIES.search(evidence))
    return info


def scan(roots, books, prior):
    isbns = {b[k] for b in books for k in ("isbn", "previewIsbn")}
    hashes = set(re.findall(r'"([0-9a-f]{64})"', json.dumps(prior)))
    files = []
    seen = {}
    for root in roots:
        if not root.is_dir() or root.is_symlink():
            raise ValueError(root)
        for path in sorted(root.rglob("*")):
            if (
                path.is_symlink()
                or path.suffix.lower() not in MEDIA
                or not path.is_file()
            ):
                continue
            if not path.resolve().is_relative_to(root.resolve()):
                raise ValueError("Path outside collection")
            with path.open("rb") as handle:
                sha = hashlib.file_digest(handle, "sha256").hexdigest()
            if sha not in seen:
                seen[sha] = inspect(path, isbns)
            # A second name for identical bytes may carry the only title clue.
            details = seen[sha].copy()
            details["seriesHit"] |= bool(SERIES.search(str(path)))
            details["isbnHits"] = sorted(
                set(details["isbnHits"])
                | {isbn for isbn in isbns if isbn in re.sub(r"[\s-]", "", str(path))}
            )
            files.append(
                dict(
                    root=str(root),
                    name=str(path.relative_to(root)),
                    sha256=sha,
                    bytes=path.stat().st_size,
                    priorMatch=sha in hashes,
                    **details,
                )
            )
    return {"roots": list(map(str, roots)), "files": files}


if __name__ == "__main__":
    books = json.loads(Path("config/textbooks.json").read_text())
    previous = Path("reports/phase6a.1-file-validation.json")
    prior = json.loads(previous.read_text()) if previous.exists() else {}
    print(json.dumps(scan(ROOTS, books, prior), indent=2))
