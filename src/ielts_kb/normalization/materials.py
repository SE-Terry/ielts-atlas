import json
import os
import subprocess
import tempfile
from pathlib import Path

import docx
import openpyxl
from bs4 import BeautifulSoup

from ielts_kb.acquisition.resources import manifest
from ielts_kb.storage import dump


def ocr(p):
    base = Path(".venv/ocr/usr").resolve()
    env = dict(os.environ, OMP_THREAD_LIMIT="1")
    cmd = "tesseract"
    if (base / "bin/tesseract").exists():
        cmd = base / "bin/tesseract"
        env.update(
            LD_LIBRARY_PATH=str(base / "lib/x86_64-linux-gnu"),
            TESSDATA_PREFIX=str(base / "share/tesseract-ocr/5/tessdata"),
        )
    return subprocess.check_output(
        [cmd, p, "stdout", "-l", "eng"], env=env, stderr=subprocess.DEVNULL, text=True
    )


def extract(item):
    p = Path(item["path"])
    cache = Path("data/private/text" if item["private"] else "data/raw/text") / (
        item["sha256"] + ".json"
    )
    if cache.exists():
        return json.loads(cache.read_text())
    text = []
    mode = "native"
    if p.suffix == ".pdf":
        text = (
            subprocess.check_output(
                ["pdftotext", "-layout", p, "-"], text=True, stderr=subprocess.DEVNULL
            )
            .rstrip("\f")
            .split("\f")
        )
        if not "".join(text).strip() and item["source"] == "legacy-msg":
            with tempfile.TemporaryDirectory() as temp:
                subprocess.run(
                    ["pdftoppm", "-scale-to", "2200", "-png", p, temp + "/pg"],
                    check=True,
                )
                text = [ocr(x) for x in sorted(Path(temp).glob("*.png"))]
                mode = "ocr"
    elif p.suffix in (".jpg", ".png"):
        text = [ocr(p)]
        mode = "ocr"
    elif p.suffix == ".docx":
        d = docx.Document(p)
        text = ["\n".join(x.text for x in d.paragraphs)]
    elif p.suffix == ".xlsx":
        text = [
            "\n".join(
                "\t".join(str(v) if v is not None else "" for v in row)
                for row in sheet.values
            )
            for sheet in openpyxl.load_workbook(p, read_only=True, data_only=True)
        ]
    elif p.suffix == ".txt":
        text = [p.read_text(encoding="utf-8-sig")]
    elif p.suffix == ".html":
        s = BeautifulSoup(p.read_bytes(), "html.parser")
        text = [(s.find("main") or s).get_text("\n", strip=True)]
    result = {"mode": mode, "pages": text}
    dump(cache, result)
    return result


def prepare(k):
    for item in manifest(k).values():
        if "path" in item:
            extract(item)
