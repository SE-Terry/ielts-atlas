import hashlib
import json
import mimetypes
import subprocess
import time
from pathlib import Path

import httpx

from ielts_kb.acquisition.browser import cfg, log
from ielts_kb.normalization import digest, stamp
from ielts_kb.storage import dump

ROOT = Path("data/raw/resources")
SOURCES = cfg["expansion"]


def manifest(k):
    p = ROOT / k / "manifest.json"
    return json.loads(p.read_text()) if p.exists() else {}


def checksum(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def download(client, url):
    for i in range(3):
        time.sleep(1 + i**2)
        try:
            r = client.get(url)
            if r.status_code == 429:
                raise ValueError("429 retry-after " + str(r.headers.get("retry-after")))
            if r.status_code < 500 or i == 2:
                r.raise_for_status()
                if not r.content:
                    raise ValueError("empty file")
                if url.endswith(".pdf") and b"%PDF" not in r.content[:1024]:
                    raise ValueError("invalid PDF")
                if url.endswith(".gz") and not r.content.startswith(b"\x1f\x8b"):
                    raise ValueError("invalid gzip")
                return r.content
        except httpx.TransportError:
            if i == 2:
                raise
    raise ValueError(url)


def acquire(k):
    s = SOURCES[k]
    index = manifest(k)
    local = s["type"] == "local_directory"
    files = (
        {
            str(p): str(p)
            for p in sorted(Path(s["location"]).rglob("*"))
            if p.is_file() and not p.is_symlink()
        }
        if local
        else s["resources"]
    )
    review = ROOT / k / "review.json"
    policy = json.loads(review.read_text()) if local and review.exists() else {}
    with httpx.Client(timeout=60, follow_redirects=True) as client:
        if any(x.get("error", "").startswith("429") for x in index.values()):
            return
        for key, url in files.items():
            private = local and not policy.get(checksum(Path(url)), {}).get("approved")
            old = index.get(key, {})
            if (
                old.get("path")
                and Path(old["path"]).is_file()
                and old.get("private") == private
                and old["origin"] == url
                and checksum(Path(old["path"])) == old["sha256"]
                and (not local or checksum(Path(url)) == old["sha256"])
            ):
                continue
            if old.get("error") and old["origin"] == url:
                continue
            try:
                data = Path(url).read_bytes() if local else download(client, url)
                sha = digest(data)
                ext = Path(url).suffix.lower() or ".html"
                path = (
                    Path("data/private/raw" if private else "data/attachments")
                    / sha[:2]
                    / (sha + ext)
                )
                path.parent.mkdir(parents=True, exist_ok=True)
                if not path.exists() or checksum(path) != sha:
                    temp = path.with_suffix(".tmp")
                    temp.write_bytes(data)
                    temp.replace(path)
                item = {
                    "source": k,
                    "key": key,
                    "origin": url,
                    "filename": Path(url).name,
                    "path": str(path),
                    "sha256": sha,
                    "size": len(data),
                    "private": private,
                    "mime": mimetypes.guess_type(path)[0] or "application/octet-stream",
                    "acquired_at": stamp(path),
                }
                if ext in (".mp3", ".mp4", ".wav"):
                    item["duration"] = float(
                        subprocess.check_output(
                            [
                                "ffprobe",
                                "-v",
                                "error",
                                "-show_entries",
                                "format=duration",
                                "-of",
                                "csv=p=0",
                                path,
                            ]
                        )
                    )
                index[key] = item
                log(k, resource=sha, size=len(data))
            except (ValueError, httpx.HTTPError, subprocess.CalledProcessError) as e:
                index[key] = {"origin": url, "error": str(e)}
                log(k, error=str(e))
            if old and old != index[key]:
                dump(
                    ROOT / k / "history" / (digest(json.dumps(old).encode()) + ".json"),
                    old,
                )
            dump(ROOT / k / "manifest.json", index)
            if index[key].get("error", "").startswith("429"):
                break
