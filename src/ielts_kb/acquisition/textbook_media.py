"""Local-only media inspection. Coordinates are PDF points from top left."""

import json
import math
import re
import subprocess
from pathlib import Path
from xml.etree import ElementTree

from pypdf import PdfReader

AUDIO = {
    "mp3": "audio/mpeg",
    "aac": "audio/aac",
    "wav": "audio/wav",
    "mov": "audio/mp4",
    "ogg": "audio/ogg",
    "flac": "audio/flac",
}


def audio(path: Path):
    raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            ",".join(AUDIO),
            "-show_entries",
            "format=duration,format_name:stream=codec_type,codec_name,sample_rate,channels:stream_disposition=attached_pic",
            "-of",
            "json",
            str(path),
        ],
        timeout=60,
    )
    data = json.loads(raw)
    # An ID3 album picture is auxiliary metadata. Reject actual video or multiple audio streams.
    (stream,) = [
        s
        for s in data["streams"]
        if not (
            s["codec_type"] == "video"
            and s.get("disposition", {}).get("attached_pic") == 1
        )
    ]
    duration = float(data["format"]["duration"])
    if (
        stream["codec_type"] != "audio"
        or not math.isfinite(duration)
        or duration <= 0
        or int(stream["sample_rate"]) <= 0
        or stream["channels"] <= 0
    ):
        raise ValueError("Invalid audio stream")
    mime = AUDIO[data["format"]["format_name"].split(",")[0]]
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            ",".join(AUDIO),
            "-i",
            str(path),
            "-map",
            "0:a:0",
            "-f",
            "null",
            "-",
        ],
        check=True,
        timeout=180,
        stderr=subprocess.PIPE,
    )
    return {
        "mime": mime,
        "duration": duration,
        "codec": stream["codec_name"],
        "sampleRate": int(stream["sample_rate"]),
        "channels": stream["channels"],
    }


def pdf_info(path: Path):
    with path.open("rb") as source:
        if source.read(5) != b"%PDF-":
            raise ValueError("Expected PDF")
        source.seek(max(0, path.stat().st_size - 1024))
        if b"%%EOF" not in source.read():
            raise ValueError("Incomplete PDF")
        source.seek(0)
        reader = PdfReader(source, strict=True)
        if reader.is_encrypted or not 1 <= len(reader.pages) <= 1500:
            raise ValueError("Encrypted, empty or oversized PDF")
        for page in reader.pages:
            if not page.mediabox.width or not page.mediabox.height:
                raise ValueError("Invalid page dimensions")
        return {
            "mime": "application/pdf",
            "pageCount": len(reader.pages),
            "encrypted": False,
            "documentTitle": str((reader.metadata or {}).get("/Title", "")),
        }


TYPES = [
    (
        "restricted",
        r"\b(answer key|suggested answers|model answers|teacher.s notes|answers and scripts)\b|^answers\b",
    ),
    ("transcript", r"^(audio ?script|recording script|transcript|tape ?script)"),
    (
        "heading",
        r"^(unit|chapter|listening|writing|reading|speaking|grammar|vocabulary)\b",
    ),
    (
        "instruction",
        r"^(choose|match|complete|read|write|listen|look|discuss|work in)\b",
    ),
    ("caption", r"^(figure|photo|diagram|table|map|chart)\s*\d+"),
    ("track-reference", r"\b(track|recording|cd)\s*\d+"),
    ("question", r"^\d+[.) ]|\?$"),
]


def layout(xml: bytes):
    # Some embedded PDF fonts emit XML 1.0 control characters via Poppler.
    clean = re.sub(rb"[\x00-\x08\x0b\x0c\x0e-\x1f]", b" ", xml)
    root = ElementTree.fromstring(clean)
    pages = []
    for number, node in enumerate(root.findall(".//{*}page"), 1):
        width, height = (float(node.attrib[k]) for k in ("width", "height"))
        blocks = []
        for b in node.findall(".//{*}block"):
            lines = [
                " ".join(w.text or "" for w in line.findall("{*}word"))
                for line in b.findall("{*}line")
            ]
            text = "\n".join(lines).strip()
            if not text:
                continue
            bbox = [float(b.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")]
            kind = next(
                (
                    label
                    for label, pattern in TYPES
                    if re.search(pattern, text, re.IGNORECASE)
                ),
                "text",
            )
            blocks.append(
                {
                    "id": f"p{number}-b{len(blocks) + 1}",
                    "text": text,
                    "bbox": bbox,
                    "kind": kind,
                    "answerSpace": bool(re.search(r"_{3,}|\.{4,}", text)),
                    "trackReferences": re.findall(
                        r"\b(?:track|recording|cd)\s*\d+(?:[.-]\d+)?",
                        text,
                        re.IGNORECASE,
                    ),
                }
            )
        left = any(b["bbox"][2] <= width * 0.51 for b in blocks)
        right = any(b["bbox"][0] >= width * 0.49 for b in blocks)
        for block in blocks:
            x, _, end, _ = block["bbox"]
            block["column"] = "full"
            if left and right:
                block["column"] = (
                    "left"
                    if end <= width * 0.51
                    else "right"
                    if x >= width * 0.49
                    else "full"
                )
        # Retain Poppler flow order. A spanning heading can interrupt columns.
        sparse = sum(len(b["text"]) for b in blocks) < 40
        pages.append(
            {
                "page": number,
                "width": width,
                "height": height,
                "blocks": blocks,
                "columns": 2 if left and right else 1,
                "ocrRequired": sparse,
                "reviewRequired": True,
            }
        )
    return pages


def pdf_pages(path: Path, count: int):
    xml = subprocess.check_output(
        ["pdftotext", "-bbox-layout", "-enc", "UTF-8", str(path), "-"], timeout=180
    )
    pages = layout(xml)
    if len(pages) != count:
        raise ValueError("Incomplete PDF extraction")
    # Preserve graphics evidence even where text extraction yields no blocks.
    with path.open("rb") as source:
        reader = PdfReader(source)
        for page, raw in zip(pages, reader.pages, strict=True):
            resource = raw.get("/Resources")
            objects = resource.get_object().get("/XObject") if resource else None
            page["imageCount"] = sum(
                obj.get_object().get("/Subtype") == "/Image"
                for obj in (objects.get_object().values() if objects else [])
            )
            # Repeated horizontal alignment is only a review cue, never a table key.
            lines = {}
            for block in page["blocks"]:
                lines.setdefault(round(block["bbox"][1] / 3), []).append(block["id"])
            page["alignedRows"] = [row for row in lines.values() if len(row) >= 2]
    return pages
