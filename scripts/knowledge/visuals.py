"""Original, fictional Academic practice. Coordinates are schematic, measured in pixels."""

import hashlib
import io
import math

from PIL import Image, ImageDraw, ImageFont

INK = "#163a37"
PAPER = "#fffdf8"
BLUE = "#c9e6ef"
SAGE = "#d3e9d4"
GOLD = "#ffe1a0"
GRAY = "#e7e8e3"


def render(key):
    image = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(image)

    def text(x, y, label, size=30, bold=False):
        font = ImageFont.truetype(
            "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size
        )
        d.multiline_text(
            (x, y), label, font=font, anchor="mm", align="center", fill=INK
        )

    def box(x, y, w, h, label, color=GRAY):
        d.rounded_rectangle(
            (x - w // 2, y - h // 2, x + w // 2, y + h // 2), 12, color, INK, 3
        )
        text(x, y, label)

    def arrow(x, y, u, v):
        a = math.atan2(v - y, u - x)
        d.line((x, y, u, v), INK, 5)
        d.polygon(
            [(u, v)]
            + [
                (u - 21 * math.cos(a + t), v - 21 * math.sin(a + t))
                for t in (-0.48, 0.48)
            ],
            INK,
        )

    title, _description, kind = TASKS[key]
    text(720, 68, title, 46, True)
    d.line((60, 122, 1380, 122), INK, 3)
    if key == "island":
        d.ellipse((100, 195, 1330, 770), SAGE, INK, 3)
        d.line([(345, 545), (465, 440), (945, 440), (1040, 595)], PAPER, 42)
        d.line([(345, 545), (465, 440), (945, 440), (1040, 595)], INK, 3)
        box(720, 300, 320, 105, "Village")
        d.line((720, 352, 720, 440), INK, 4)
        text(730, 485, "Coastal road")
        box(310, 545, 220, 95, "Pier", BLUE)
        box(1040, 595, 220, 95, "Hotel")
        box(520, 395, 145, 80, "Site A", GOLD)
        box(1040, 393, 145, 80, "Site B", GOLD)
        box(645, 630, 340, 115, "Bird reserve", SAGE)
        text(245, 230, "Sea")
        arrow(1310, 290, 1310, 187)
        text(1310, 159, "N")
    elif key == "depots":
        for offset, year in [(0, "1990"), (690, "Today")]:
            text(offset + 375, 176, year, 36, True)
            x = offset + 80
            d.rectangle((x, 235, x + 590, 745), GRAY, INK, 3)
            d.rectangle((x, 435, x + 590, 495), PAPER)
            text(x + 300, 465, "Station Road")
            box(x + 155, 335, 270, 155, "Station", BLUE)
            if offset:
                box(x + 445, 335, 247, 155, "Bus bays", BLUE)
                box(x + 146, 615, 245, 190, "Apartments")
                box(x + 435, 615, 265, 190, "Public park", SAGE)
            else:
                box(x + 445, 335, 247, 155, "Car park")
                box(x + 295, 615, 535, 190, "Freight depot", GOLD)
            text(x + 296, 784, "Railway line")
            d.line((x, 817, x + 590, 817), INK, 8)
    elif key == "return":
        for x, y, label in [
            (295, 270, "Bottles collected"),
            (720, 270, "Glass inspected"),
            (1145, 270, "Damaged glass"),
            (1145, 625, "Melt and mould"),
            (720, 625, "Wash and refill"),
            (295, 625, "Delivery to shops"),
        ]:
            box(x, y, 340, 132, label, BLUE if x == 720 else SAGE)
        for line in [
            (465, 270, 550, 270),
            (890, 270, 975, 270),
            (1145, 336, 1145, 559),
            (975, 625, 890, 625),
            (550, 625, 465, 625),
            (295, 559, 295, 336),
            (720, 336, 720, 559),
        ]:
            arrow(*line)
        text(846, 445, "Intact bottles", 26)
    elif key == "water":
        box(260, 252, 360, 140, "Rain from roofs", BLUE)
        box(260, 600, 360, 140, "Storage tank", BLUE)
        box(720, 600, 305, 140, "Sand filter", GOLD)
        box(1170, 600, 345, 140, "Irrigation", SAGE)
        box(720, 252, 305, 140, "UV treatment")
        box(1170, 252, 345, 140, "Indoor supply", SAGE)
        for line in [
            (260, 322, 260, 530),
            (440, 600, 567, 600),
            (873, 600, 997, 600),
            (720, 530, 720, 322),
            (873, 252, 997, 252),
        ]:
            arrow(*line)
    else:
        for i, label in enumerate(
            [
                "Harvest cane",
                "Crush stalks",
                "Filter juice",
                "Heat to form syrup",
                "Cool and crystallise",
                "Separate crystals",
            ]
        ):
            x = [260, 720, 1180, 1180, 720, 260][i]
            box(x, 270 if i < 3 else 605, 380, 160, label, GOLD if i >= 3 else SAGE)
        for line in [
            (450, 270, 530, 270),
            (910, 270, 990, 270),
            (1180, 350, 1180, 525),
            (990, 605, 910, 605),
            (530, 605, 450, 605),
        ]:
            arrow(*line)
    if kind == "map":
        text(720, 850, "Schematic plan · not to scale", 21)
    out = io.BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


TASKS = {
    "island": (
        "Two proposed sites for an island clinic",
        "The map shows two proposed locations for a clinic on an island.",
        "map",
    ),
    "depots": (
        "Westford station district",
        "The plans show the area around Westford station in 1990 and today.",
        "map",
    ),
    "return": (
        "Glass bottle reuse and recycling",
        "The diagram shows how a local bottling company handles returned glass bottles.",
        "process",
    ),
    "water": (
        "Rainwater use in a housing development",
        "The diagram shows how collected rainwater reaches two different destinations.",
        "process",
    ),
    "cane": (
        "From sugar cane to sugar crystals",
        "The diagram shows the main stages in the production of sugar crystals from sugar cane.",
        "process",
    ),
}


def add_visuals(root, tables, write):
    src = "atlas-academic"
    tables["sources"].append(
        (src, "IELTS Atlas", "Original illustrated practice for family use", None)
    )
    for key, (_, description, kind) in TASKS.items():
        raw = render(key)
        h = hashlib.sha256(raw).hexdigest()
        rel = f"{h[:2]}/{h}.png"
        target = root / "assets" / rel
        if write:
            target.parent.mkdir(exist_ok=True)
            if not target.exists():
                tmp = target.with_suffix(".partial")
                tmp.write_bytes(raw)
                tmp.replace(target)
            if target.read_bytes() != raw:
                raise ValueError("Visual mismatch")
        body = (
            description
            + "\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words."
        )
        id = "atlas-academic-" + key + "-v1"
        tables["assets"].append((h, rel, len(raw), "image/png", None, "file", []))
        tables["documents"].append(
            (h, src, "practice", h, "IELTS Atlas original", key + ".png", None)
        )
        tables["identities"].append((id, "writing"))
        tables["canonical"].append((id, body))
        tables["prompts"].append(
            (
                id,
                id,
                src,
                None,
                "Atlas original",
                "Academic Writing Task 1",
                "writing",
                "Academic",
                1,
                "original_practice",
                True,
                kind,
                h,
                1,
                None,
                None,
                [],
                [],
                [],
                None,
                None,
                [],
            )
        )
