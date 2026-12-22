"""Private read-only inventory. Do not scan recordings, credentials or personal records."""

import collections
import hashlib
import json
import os
import sqlite3
import subprocess
from pathlib import Path

from PIL import Image


def validate(p):
    with p.open("rb") as f:
        sig = f.read(24)
    cmd = None
    if sig.startswith(b"%PDF"):
        cmd = ["pdfinfo", str(p)]
        kind = "pdf"
    elif sig.startswith((b"\x89PNG", b"\xff\xd8", b"GIF8")) or sig[8:12] == b"WEBP":
        with Image.open(p) as im:
            im.load()
            return {
                "kind": im.format,
                "width": im.width,
                "height": im.height,
                "valid": True,
            }
    elif (
        sig.startswith((b"ID3", b"OggS", b"fLaC"))
        or sig[8:12] in [b"ftyp", b"WAVE"]
        or p.suffix.lower() in {".mp3", ".wav", ".aac", ".m4a", ".ogg", ".flac"}
        or (len(sig) >= 2 and sig[0] == 255 and sig[1] >= 224)
    ):
        cmd = [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-threads",
            "1",
            "-i",
            str(p),
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-",
        ]
        kind = "audio"
    elif p.suffix in {".json", ".jsonl"}:
        with p.open() as f:
            n = (
                sum(1 for l in f if json.loads(l) is not None)
                if p.suffix == ".jsonl"
                else len(json.load(f))
            )
        return {"kind": p.suffix, "entries": n, "valid": True}
    elif sig.startswith(b"SQLite format"):
        con = sqlite3.connect(p.as_uri() + "?mode=ro&immutable=1", uri=True)
        return {
            "kind": "sqlite",
            "valid": con.execute("pragma quick_check").fetchone() == ("ok",),
            "tables": {
                k: con.execute(
                    'select count(*) from "' + k.replace('"', '""') + '"'
                ).fetchone()[0]
                for (k,) in con.execute(
                    "select name from sqlite_master where type='table'"
                )
            },
        }
    else:
        return {"kind": p.suffix.lower(), "valid": None}
    r = subprocess.run(cmd, capture_output=True, timeout=240, check=False)
    out = {"kind": kind, "valid": r.returncode == 0}
    if kind == "audio" and out["valid"]:
        meta = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "a:0",
                    "-show_entries",
                    "stream=codec_name,sample_rate,channels:format=duration",
                    "-of",
                    "json",
                    str(p),
                ],
                timeout=20,
            )
        )
        out.update(meta["streams"][0], seconds=float(meta["format"]["duration"]))
    if kind == "pdf" and out["valid"]:
        out["pages"] = int(
            next(
                l.split()[-1] for l in r.stdout.splitlines() if l.startswith(b"Pages:")
            )
        )
    return out


def inventory(roots):
    seen = {}
    files = []
    links = {}
    checks = {}
    for label, root in roots.items():
        for p in sorted(root.rglob("*")):
            name = label + "/" + str(p.relative_to(root))
            if p.is_symlink():
                links[name] = {"target": str(p.resolve()), "exists": p.exists()}
                continue
            if not p.is_file():
                continue
            s = p.stat()
            key = s.st_dev, s.st_ino
            if key not in seen:
                with p.open("rb") as f:
                    seen[key] = (hashlib.file_digest(f, "sha256").hexdigest(), name)
            digest, first = seen[key]
            files.append(
                {
                    "path": name,
                    "sha256": digest,
                    "size": s.st_size,
                    "allocated": s.st_blocks * 512 if first == name else 0,
                    "inodeSource": first,
                    "links": s.st_nlink,
                }
            )
    stats = {
        "paths": len(files),
        "inodes": len(seen),
        "unique": len({x[0] for x in seen.values()}),
        "logical": sum(f["size"] for f in files),
        "allocated": sum(f["allocated"] for f in files),
        "formats": collections.Counter(Path(f["path"]).suffix.lower() for f in files),
    }
    return {"stats": stats, "files": files, "symlinks": links, "checks": checks}


if __name__ == "__main__":
    m = Path(os.environ["M"])
    d = Path(os.environ["D"])
    roots = {k: m / k for k in ["data", "Legacy MsG", "exports"]} | {
        k: d / k
        for k in [
            "textbooks",
            "phase6f/library",
            "cambridge-inbox",
            "rubric",
            "admin-staging",
            "calibration",
        ]
    }
    inv = inventory(roots)
    report = Path("reports/phase9.0-resource-inventory.json")
    report.write_text(json.dumps(inv))
    print(inv["stats"], flush=True)
    for f in inv["files"]:
        h = f["sha256"]
        if h in inv["checks"]:
            continue
        path = f["path"]
        p = (m if path.split("/")[0] in ["data", "Legacy MsG", "exports"] else d) / path
        try:
            inv["checks"][h] = validate(p)
        except (OSError, ValueError, subprocess.SubprocessError, sqlite3.Error, TypeError, IndexError, KeyError) as e:
            inv["checks"][h] = {"valid": False, "error": type(e).__name__}
    report.write_text(json.dumps(inv))
    print(
        collections.Counter((x.get("kind"), x["valid"]) for x in inv["checks"].values())
    )
