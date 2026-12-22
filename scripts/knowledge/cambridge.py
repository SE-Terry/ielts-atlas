"""Digest-only staging of private archives. Requires rarfile and unrar for solid RAR."""

import hashlib
import json
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path

import rarfile
from inventory import validate


def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def stage(source, dest):
    dest.mkdir(parents=True, exist_ok=True)
    report = []

    def scan(arc, ext, identity, depth=0):
        nonlocal budget
        with (zipfile.ZipFile if ext == ".zip" else rarfile.RarFile)(arc) as archive:
            for i, e in enumerate(archive.infolist()):
                if len(report) > 5000:
                    raise ValueError("Too many members")
                if e.is_dir():
                    continue
                name = e.filename
                suffix = Path(name).suffix.lower()
                row = {
                    "collection": f.stem,
                    "index": i,
                    "name": name,
                    "archive": identity,
                    "eligible": False,
                }
                report.append(row)
                if suffix not in (
                    ".pdf",
                    ".mp3",
                    ".wav",
                    ".m4a",
                    ".flac",
                    ".ogg",
                    ".rar",
                    ".zip",
                ):
                    continue
                if e.file_size > 512 * 1024**2 or e.file_size > budget:
                    raise ValueError("Oversize")
                if ext == ".rar" and (not e.is_file() or e.needs_password()):
                    continue
                with tempfile.NamedTemporaryFile(dir=dest) as t, archive.open(e) as src:
                    while block := src.read(65536):
                        budget -= len(block)
                        if budget < 0 or t.tell() + len(block) > 512 * 1024**2:
                            raise ValueError("Expansion limit")
                        t.write(block)
                    t.flush()
                    if t.tell() != e.file_size:
                        raise ValueError("Short read")
                    key = digest(Path(t.name))
                    row.update(sha256=key, known=key in expected, size=t.tell())
                    if suffix in (".zip", ".rar"):
                        if depth < 2:
                            try:
                                scan(t.name, suffix, key, depth + 1)
                            except (rarfile.Error, zipfile.BadZipFile) as err:
                                row["error"] = type(err).__name__
                        continue
                    p = dest / (key + suffix)
                    if not p.exists():
                        os.link(t.name, p)
                    if digest(p) != key:
                        raise ValueError("Corrupt object")
                meta = dest / (key + ".json")
                if not meta.exists():
                    meta.write_text(json.dumps(validate(p)))
                row.update(json.loads(meta.read_text()))
                if row.get("kind") == "pdf" and row["valid"]:
                    text = dest / (key + ".txt")
                    if not text.exists():
                        subprocess.run(
                            ["pdftotext", "-layout", p, text],
                            check=True,
                            timeout=120,
                            stderr=subprocess.DEVNULL,
                        )
                    print(
                        f.stem, key[:8], row["pages"], text.stat().st_size, flush=True
                    )

    for f in sorted(source.glob("cam-*.json"), reverse=True):
        m = json.loads(f.read_text())
        arc = source / m["file"]
        if (
            arc.parent.resolve() != source.resolve()
            or arc.is_symlink()
            or digest(arc) != m["sha256"]
        ):
            raise ValueError(f)
        expected = {x.get("sha256") for x in m["entries"]}
        budget = 4 * 1024**3
        try:
            scan(arc, arc.suffix, m["sha256"])
        except (rarfile.Error, zipfile.BadZipFile) as err:
            report.append({"collection": f.stem, "error": type(err).__name__})
        print(f.stem, len(report), flush=True)
        (dest / "inventory.json").write_text(json.dumps(report))


if __name__ == "__main__":
    stage(Path(os.environ["D"]) / "cambridge-inbox", Path(os.environ["K"]) / "cam")
