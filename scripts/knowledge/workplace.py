"""Acquire one OGL text. A change to reviewed wording requires a fresh key review."""

import datetime
import hashlib
import json
import os
import textwrap
from pathlib import Path

import httpx
from bs4 import BeautifulSoup
from PIL import Image, ImageDraw, ImageFont

URL = "https://www.gov.uk/holiday-entitlement-rights/booking-time-off"
LICENSE = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
CREDIT = "Contains public sector information licensed under the Open Government Licence v3.0."
QUESTIONS = """Decide whether these statements agree with the passage. Write TRUE if the passage agrees, FALSE if it contradicts the statement or NOT GIVEN if the passage does not say.
1. The general rule requires a worker to give two days’ notice to take one day off.
2. A contract can change the usual notice requirements.
3. An employer may prevent a worker from taking any leave at all.
4. Most part-time workers prefer to use their leave in half days.
5. The employer decides how part of a day’s leave is taken.
6. An employer may require an ill employee to take holiday leave."""


def acquire(root):
    root.mkdir(exist_ok=True)
    raw = root / "holiday.html"
    if not raw.exists():
        response = httpx.get(URL, timeout=30)
        response.raise_for_status()
        if "text/html" not in response.headers.get("content-type", ""):
            raise ValueError("Unexpected source type")
        raw.write_bytes(response.content)
    doc = BeautifulSoup(raw.read_text(), "html.parser")
    if not doc.select_one(f'a[rel="license"][href="{LICENSE}"]'):
        raise ValueError("Check licence")
    body = "\n\n".join(
        e.get_text(" ", strip=True)
        for e in doc.select_one("[data-module=govspeak]").select("p,li,h2")
    )
    if (
        hashlib.sha256(body.encode()).hexdigest()
        != "8c1af985e2c220c63327dad157f74c3d5f9bfe4427d10459d6cc8ffc831275b9"
    ):
        raise ValueError("Review changed text and key")
    passage = "Booking time off\n\n" + body + "\n\nGOV.UK · " + CREDIT + "\n" + LICENSE
    canvas = Image.new("RGB", (1300, 1850), "white")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype("DejaVuSans.ttf", 23)
    y = 55
    for line in (passage + "\n\nAtlas practice\n" + QUESTIONS).splitlines():
        for fragment in textwrap.wrap(line, 88) or [""]:
            if y > 1810 or draw.textlength(fragment, font=font) > 1190:
                raise ValueError("Page overflow")
            draw.text((50, y), fragment, font=font, fill="#163532")
            y += 29
    pdf = root / "workplace.pdf"
    canvas.save(pdf, creationDate="D:20261222000000Z", modDate="D:20261222000000Z")
    return {
        "id": "workplace-leave-v1",
        "source": "govuk-atlas",
        "name": "Booking time off",
        "area": "General Training Reading",
        "link": URL,
        "rights": CREDIT,
        "acquired": datetime.datetime.fromtimestamp(
            raw.stat().st_mtime, datetime.UTC
        ).isoformat(),
        "original": hashlib.sha256(raw.read_bytes()).hexdigest(),
        "pdf": hashlib.sha256(pdf.read_bytes()).hexdigest(),
        "pages": [1, 2],
        "ends": [6],
        "groups": "6:tf",
        "passage": passage,
        "instructions": QUESTIONS,
        "keys": ["FALSE", "TRUE", "FALSE", "NOT GIVEN", "TRUE", "FALSE"],
        "review": "Atlas original answers based on notice example, contractual exception, leave right, unspecified preference, discretion and sickness example.",
        "eligible": True,
    }


if __name__ == "__main__":
    root = Path(os.environ["K"]) / "external"
    (root / "practice.json").write_text(json.dumps(acquire(root), indent=2))
