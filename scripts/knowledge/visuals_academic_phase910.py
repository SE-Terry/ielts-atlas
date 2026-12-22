"""Phase 9.10 original Academic Writing Task 1 visuals: 9 maps and 13 processes.

Selected from a larger draft set. Drafts were dropped when they repeated a published or existing
task, when the drawing hid labels or explained the process wrongly, or when they only relabelled a
drawing that is already here. Every task is written and drawn by IELTS Atlas for practice and is
not presented as a past IELTS question. Existing visuals and their ids are untouched.
"""

from __future__ import annotations

import hashlib
import io
import math
import textwrap
from typing import Any

from PIL import Image, ImageDraw, ImageFont

INK = "#163a37"
PAPER = "#fffdf8"
BLUE = "#c9e6ef"
WATER = "#b7deec"
SAND = "#f6e7c1"
SAGE = "#d3e9d4"
GOLD = "#ffe1a0"
CORAL = "#f7d6cc"
LAVENDER = "#e3dcf2"
GRAY = "#e7e8e3"
SLATE = "#cfd6d3"
WHITE = "#ffffff"


def _font(size: int, bold: bool = False):
    return ImageFont.truetype(
        "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size
    )


def _draw_text(d: ImageDraw.ImageDraw, x: int, y: int, label: str, size: int = 21, bold: bool = False, fill: str = INK):
    d.multiline_text((x, y), label, font=_font(size, bold), anchor="mm", align="center", fill=fill)


def _draw_compass(d: ImageDraw.ImageDraw, cx: int = 1390, cy: int = 215):
    d.line((cx, cy + 55, cx, cy - 12), INK, 4)
    d.polygon([(cx, cy - 22), (cx - 10, cy), (cx + 10, cy)], INK)
    _draw_text(d, cx, cy - 40, "N", 22, True)


def _draw_arrow(d: ImageDraw.ImageDraw, x1: float, y1: float, x2: float, y2: float, width: int = 5):
    a = math.atan2(y2 - y1, x2 - x1)
    d.line((x1, y1, x2, y2), INK, width)
    d.polygon(
        [(x2, y2)]
        + [(x2 - 17 * math.cos(a + t), y2 - 17 * math.sin(a + t)) for t in (-0.48, 0.48)],
        INK,
    )


# ---------------------------------------------------------------------------
# MAP RENDERER 2: Coastal / Island before-and-after map
# ---------------------------------------------------------------------------
def _render_island_map(
    title: str,
    left_year: str,
    right_year: str,
    left_features: list[tuple[int, int, int, int, str, str]],
    right_features: list[tuple[int, int, int, int, str, str]],
    coast_note: str,
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    for idx, (yr, feats) in enumerate([(left_year, left_features), (right_year, right_features)]):
        x0 = 65 + idx * 670
        _draw_text(d, x0 + 310, 142, yr, 30, True)
        # Sea backdrop
        d.rectangle((x0, 175, x0 + 620, 760), WATER, INK, 3)
        # Organic island / peninsula land contour
        d.rounded_rectangle((x0 + 45, 235, x0 + 575, 680), 95, SAGE, INK, 3)
        # Western sandy beach arc
        d.rounded_rectangle((x0 + 45, 340, x0 + 110, 565), 30, SAND, INK, 2)
        _draw_text(d, x0 + 78, 452, "Beach", 16, True)
        # Southern pier / jetty on developed panel or both
        for fx, fy, fw, fh, lbl, col in feats:
            d.rounded_rectangle((x0 + fx - fw // 2, 175 + fy - fh // 2, x0 + fx + fw // 2, 175 + fy + fh // 2), 10, col, INK, 2)
            _draw_text(d, x0 + fx, 175 + fy, lbl, 16, False)
        _draw_text(d, x0 + 310, 735, coast_note, 17, True)

    _draw_compass(d, 1392, 235)
    _draw_text(d, 720, 828, "Coastal plan · Scale approx. 100 metres · IELTS Atlas original diagram", 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# ---------------------------------------------------------------------------
# MAP RENDERER 3: Multi-room Architectural Floor Plan (Before & After)
# ---------------------------------------------------------------------------
def _render_floorplan_map(
    title: str,
    left_label: str,
    right_label: str,
    left_rooms: list[tuple[int, int, int, int, str, str]],
    right_rooms: list[tuple[int, int, int, int, str, str]],
    entrance_label: str = "Main Entrance",
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    for idx, (lbl, rooms) in enumerate([(left_label, left_rooms), (right_label, right_rooms)]):
        x0 = 65 + idx * 670
        _draw_text(d, x0 + 310, 145, lbl, 30, True)
        # Building shell
        d.rectangle((x0, 180, x0 + 620, 735), WHITE, INK, 4)
        for rx, ry, rw, rh, rlbl, col in rooms:
            d.rectangle((x0 + rx, 180 + ry, x0 + rx + rw, 180 + ry + rh), col, INK, 2)
            _draw_text(d, x0 + rx + rw // 2, 180 + ry + rh // 2, rlbl, 18, False)
        # Main entrance gap at bottom centre
        d.rectangle((x0 + 235, 726, x0 + 385, 744), PAPER, PAPER, 1)
        _draw_text(d, x0 + 310, 764, entrance_label, 19, True)

    _draw_text(d, 720, 830, "Interior architectural floor plan · Not to scale · IELTS Atlas original diagram", 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# ---------------------------------------------------------------------------
# MAP RENDERER 4: River-crossing Urban Redevelopment Map (Two periods)
# ---------------------------------------------------------------------------
def _render_river_town_map(
    title: str,
    left_year: str,
    right_year: str,
    left_zones: list[tuple[int, int, int, int, str, str]],
    right_zones: list[tuple[int, int, int, int, str, str]],
    river_name: str,
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    for idx, (yr, zones) in enumerate([(left_year, left_zones), (right_year, right_zones)]):
        x0 = 65 + idx * 670
        _draw_text(d, x0 + 310, 145, yr, 30, True)
        d.rectangle((x0, 180, x0 + 620, 755), "#f5f6f0", INK, 3)
        # Winding vertical river channel
        d.rectangle((x0 + 275, 182, x0 + 345, 753), WATER, INK, 2)
        _draw_text(d, x0 + 310, 220, river_name, 16, True)
        # Bridge across river
        d.rectangle((x0 + 260, 445, x0 + 360, 485), GOLD, INK, 2)
        _draw_text(d, x0 + 310, 465, "Bridge", 15, True)
        for zx, zy, zw, zh, zlbl, col in zones:
            d.rounded_rectangle((x0 + zx, 180 + zy, x0 + zx + zw, 180 + zy + zh), 10, col, INK, 2)
            _draw_text(d, x0 + zx + zw // 2, 180 + zy + zh // 2, zlbl, 18, False)

    _draw_compass(d, 1392, 235)
    _draw_text(d, 720, 828, "Urban development plan · Not to scale · IELTS Atlas original diagram", 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# ---------------------------------------------------------------------------
# PROCESS RENDERER 1: Circular Radial Life-Cycle Diagram
# ---------------------------------------------------------------------------
def _render_cycle_process(
    title: str,
    centre_label: str,
    stages: list[tuple[str, str, str]],  # (stage_title, duration_or_detail, color)
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    cx, cy = 720, 465
    rx, ry = 430, 245
    d.ellipse((cx - 135, cy - 82, cx + 135, cy + 82), GOLD, INK, 3)
    _draw_text(d, cx, cy, centre_label, 22, True)

    n = len(stages)
    pts: list[tuple[int, int]] = []
    for i in range(n):
        ang = -math.pi / 2 + 2 * math.pi * i / n
        pts.append((int(cx + rx * math.cos(ang)), int(cy + ry * math.sin(ang))))

    bw, bh = 250, 118
    for i, ((lbl, detail, col), (px, py)) in enumerate(zip(stages, pts), 1):
        d.rounded_rectangle((px - bw // 2, py - bh // 2, px + bw // 2, py + bh // 2), 14, col, INK, 3)
        _draw_text(d, px, py - 34, f"Stage {i}", 16, True)
        _draw_text(d, px, py - 2, lbl, 19, True)
        _draw_text(d, px, py + 34, detail, 15, False)

    # Arrows around the ring
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        ang = math.atan2(y2 - y1, x2 - x1)
        sx = x1 + 132 * math.cos(ang)
        sy = y1 + 66 * math.sin(ang)
        ex = x2 - 132 * math.cos(ang)
        ey = y2 - 66 * math.sin(ang)
        _draw_arrow(d, sx, sy, ex, ey, 4)

    _draw_text(d, 720, 832, "Natural / closed-loop cycle · IELTS Atlas original diagram", 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# ---------------------------------------------------------------------------
# PROCESS RENDERER 2: Converging Dual-Input Industrial Pipeline
# ---------------------------------------------------------------------------
def _render_dual_input_process(
    title: str,
    top_inputs: list[tuple[str, str]],
    bot_inputs: list[tuple[str, str]],
    merged_steps: list[tuple[str, str]],
    byproduct_note: str,
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    bw, bh = 240, 120
    # Top branch (left)
    txs = [195, 495]
    for i, (lbl, col) in enumerate(top_inputs):
        d.rounded_rectangle((txs[i] - bw // 2, 235 - bh // 2, txs[i] + bw // 2, 235 + bh // 2), 12, col, INK, 3)
        _draw_text(d, txs[i], 235, lbl, 19, False)
    _draw_arrow(d, txs[0] + bw // 2 + 5, 235, txs[1] - bw // 2 - 5, 235)

    # Bottom branch (left)
    for i, (lbl, col) in enumerate(bot_inputs):
        d.rounded_rectangle((txs[i] - bw // 2, 560 - bh // 2, txs[i] + bw // 2, 560 + bh // 2), 12, col, INK, 3)
        _draw_text(d, txs[i], 560, lbl, 19, False)
    _draw_arrow(d, txs[0] + bw // 2 + 5, 560, txs[1] - bw // 2 - 5, 560)

    # Merged steps (right, 3 stages)
    mxs = [795, 1065, 1300]
    mbw = 210
    for i, (lbl, col) in enumerate(merged_steps):
        d.rounded_rectangle((mxs[i] - mbw // 2, 398 - 70, mxs[i] + mbw // 2, 398 + 70), 14, col, INK, 3)
        _draw_text(d, mxs[i], 398, lbl, 19, False)
    _draw_arrow(d, txs[1] + bw // 2 + 5, 245, mxs[0] - mbw // 2 - 6, 375)
    _draw_arrow(d, txs[1] + bw // 2 + 5, 550, mxs[0] - mbw // 2 - 6, 420)
    _draw_arrow(d, mxs[0] + mbw // 2 + 5, 398, mxs[1] - mbw // 2 - 5, 398)
    _draw_arrow(d, mxs[1] + mbw // 2 + 5, 398, mxs[2] - mbw // 2 - 5, 398)

    # Byproduct / quality control box
    d.rounded_rectangle((790, 625, 1340, 720), 12, GRAY, INK, 2)
    _draw_text(d, 1065, 672, textwrap.fill(byproduct_note, 46), 18, False)
    _draw_arrow(d, mxs[1], 398 + 72, 1065, 620)

    _draw_text(d, 720, 832, "Dual-stream manufacturing schematic · IELTS Atlas original diagram", 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# ---------------------------------------------------------------------------
# PROCESS RENDERER 3: Layered Cross-Section Engineering / Natural Schematic
# ---------------------------------------------------------------------------
def _render_cross_section_process(
    title: str,
    layers: list[tuple[str, str]],  # 3 horizontal strata top -> bottom (label, fill)
    nodes: list[tuple[int, int, int, int, str, str]],  # (cx, cy, w, h, label, fill)
    arrows: list[tuple[int, int, int, int]],
    footer: str,
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    y_bands = [(130, 340), (340, 555), (555, 765)]
    for (y0, y1), (llbl, lcol) in zip(y_bands, layers):
        d.rectangle((70, y0, 1370, y1), lcol, INK, 2)
        # On the right, where no arrow crosses it.
        d.text((1352, y0 + 12), llbl, font=_font(17, True), fill=INK, anchor="ra")

    for cx, cy, w, h, lbl, col in nodes:
        d.rounded_rectangle((cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2), 12, col, INK, 3)
        _draw_text(d, cx, cy, lbl, 19, False)

    for x1, y1, x2, y2 in arrows:
        _draw_arrow(d, x1, y1, x2, y2, 4)

    _draw_text(d, 720, 828, footer, 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# ---------------------------------------------------------------------------
# PROCESS RENDERER 4: 8-Stage Serpentine + Branch Process
# ---------------------------------------------------------------------------
def _render_serpentine_process(
    title: str,
    steps: list[tuple[str, str]],
    branch_text: str,
) -> bytes:
    img = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(img)
    _draw_text(d, 720, 56, title, 38, True)
    d.line((60, 102, 1380, 102), INK, 3)

    n = len(steps)
    top_n = (n + 1) // 2
    bot_n = n - top_n
    bw = 265 if top_n == 4 else 335
    bh = 140
    top_xs = [int(185 + i * ((1440 - 370) / max(1, top_n - 1))) for i in range(top_n)]
    bot_xs = [int(185 + i * ((1440 - 370) / max(1, bot_n - 1))) for i in range(bot_n)]
    bot_xs.reverse()
    coords = [(x, 270) for x in top_xs] + [(x, 625) for x in bot_xs]

    for idx, ((lbl, col), (cx, cy)) in enumerate(zip(steps, coords), 1):
        d.rounded_rectangle((cx - bw // 2, cy - bh // 2, cx + bw // 2, cy + bh // 2), 14, col, INK, 3)
        _draw_text(d, cx, cy - bh // 2 + 22, f"Step {idx}", 17, True)
        _draw_text(d, cx, cy + 12, lbl, 19, False)

    for i in range(top_n - 1):
        _draw_arrow(d, top_xs[i] + bw // 2 + 6, 270, top_xs[i + 1] - bw // 2 - 6, 270)
    _draw_arrow(d, top_xs[-1], 270 + bh // 2 + 6, bot_xs[0], 625 - bh // 2 - 6)
    for i in range(bot_n - 1):
        _draw_arrow(d, bot_xs[i] - bw // 2 - 6, 625, bot_xs[i + 1] + bw // 2 + 6, 625)

    d.rounded_rectangle((280, 415, 1160, 480), 10, WHITE, INK, 2)
    _draw_text(d, 720, 448, branch_text, 18, False)
    _draw_text(d, 720, 832, "Production sequence · IELTS Atlas original diagram", 19, False)
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


# Maps, then processes.
PHASE910_TASKS: dict[str, dict[str, Any]] = {
    # Site-Selection Comparison Maps

    # Coastal / Island Development Maps
    "island-wetland-reserve": {
        "title": "Estuary Island wetland conservation plan",
        "description": "The diagrams show Estuary Island in 2005 and after a wetland restoration project in 2025.",
        "kind": "map",
        "themes": ["map", "ecology", "conservation"],
        "render": lambda: _render_island_map(
            "Estuary Island wetland restoration (2005 vs 2025)", "2005", "2025",
            [(240, 240, 175, 95, "Drained cattle\npasture", GOLD), (455, 280, 155, 90, "Disused farm\nbarns", GRAY)],
            [(235, 215, 165, 95, "Re-flooded Reed\nMarsh", BLUE), (450, 215, 155, 90, "Education Centre\n& Viewing Deck", CORAL),
             (355, 365, 210, 80, "Elevated Timber\nBirdwatching Trail", SAGE), (260, 480, 160, 60, "Eco-Ferry\nLanding", BLUE)],
            "Tidal Estuary Water",
        ),
    },

    # Architectural Floor Plans
    "floor-art-gallery": {
        "title": "Civic Art Gallery ground-floor redesign",
        "description": "The floor plans show the ground floor of the Civic Art Gallery in 2005 and after redevelopment today.",
        "kind": "map",
        "themes": ["map", "architecture", "culture"],
        "render": lambda: _render_floorplan_map(
            "Civic Art Gallery ground-floor redesign", "2005", "Today",
            [(15, 15, 285, 175, "Gallery 1\n(19th Century)", BLUE), (315, 15, 290, 175, "Gallery 2\n(Portraits)", BLUE),
             (15, 205, 195, 175, "Archive\nStorage", GRAY), (225, 205, 380, 175, "Central Sculpture\nCourt", GOLD),
             (15, 395, 205, 145, "Staff Offices", GRAY), (400, 395, 205, 145, "Ticket Desk", CORAL)],
            [(15, 15, 285, 175, "Gallery 1\n(Permanent)", BLUE), (315, 15, 290, 175, "Digital Media\nExhibition", LAVENDER),
             (15, 205, 195, 175, "Interactive\nWorkshop", SAGE), (225, 205, 380, 175, "Glass Atrium &\nCafe Terrace", GOLD),
             (15, 395, 205, 145, "Lift & Accessible\nFacilities", BLUE), (400, 395, 205, 145, "Bookshop &\nWelcome Desk", CORAL)],
        ),
    },
    "floor-student-hub": {
        "title": "College Student Commons renovation",
        "description": "The floor plans illustrate how a college student commons building was reorganised between 2012 and 2024.",
        "kind": "map",
        "themes": ["map", "education", "architecture"],
        "render": lambda: _render_floorplan_map(
            "College Student Commons renovation (2012 vs 2024)", "2012", "2024",
            [(15, 15, 290, 200, "Quiet Reading\nRoom", BLUE), (320, 15, 285, 200, "Desktop Computer\nLab", GRAY),
             (15, 230, 290, 155, "Photocopy &\nPrint Room", SLATE), (320, 230, 285, 155, "Vending Area", GOLD),
             (15, 400, 195, 140, "Admin Desk", CORAL), (410, 400, 195, 140, "Noticeboards", GRAY)],
            [(15, 15, 290, 200, "Collaborative\nGroup Pods", SAGE), (320, 15, 285, 200, "Media Editing &\nPodcast Suite", LAVENDER),
             (15, 230, 290, 155, "Quiet Focus\nBooths", BLUE), (320, 230, 285, 155, "Student Espresso\nBar & Lounge", GOLD),
             (15, 400, 195, 140, "IT & Study\nAdvice Desk", CORAL), (410, 400, 195, 140, "Lockers & Device\nCharging", BLUE)],
        ),
    },
    "floor-science-museum": {
        "title": "Natural History Wing modernisation",
        "description": "The plans show the layout of the Natural History Wing of a museum in 1998 and today.",
        "kind": "map",
        "themes": ["map", "science", "museum"],
        "render": lambda: _render_floorplan_map(
            "Natural History Wing modernisation (1998 vs Today)", "1998", "Today",
            [(15, 15, 295, 185, "Fossil Cases", GOLD), (325, 15, 280, 185, "Mineral Room", GRAY),
             (15, 215, 295, 165, "Taxidermy Hall", SLATE), (325, 215, 280, 165, "Curator Office", GRAY),
             (15, 395, 200, 145, "Cloakroom", BLUE), (405, 395, 200, 145, "Information", CORAL)],
            [(15, 15, 295, 185, "Dinosaur Skeleton\nHall", GOLD), (325, 15, 280, 185, "Earth & Climate\nDome", BLUE),
             (15, 215, 295, 165, "Biodiversity\nInteractive Lab", SAGE), (325, 215, 280, 165, "3D Screening\nTheatre", LAVENDER),
             (15, 395, 200, 145, "Family Cafe", CORAL), (405, 395, 200, 145, "Museum Shop &\nTickets", GOLD)],
        ),
    },
    "floor-health-clinic": {
        "title": "Community Health Clinic expansion",
        "description": "The floor plans show a local health clinic before and after a 2022 modernisation project.",
        "kind": "map",
        "themes": ["map", "healthcare", "architecture"],
        "render": lambda: _render_floorplan_map(
            "Community Health Clinic (Before vs After 2022)", "Before", "After 2022",
            [(15, 15, 190, 180, "Doctor\nRoom 1", BLUE), (215, 15, 190, 180, "Doctor\nRoom 2", BLUE),
             (415, 15, 190, 180, "Paper Records\nRoom", GRAY), (15, 210, 390, 175, "Open Waiting\nHall", GOLD),
             (415, 210, 190, 175, "Treatment\nBay", SAGE), (15, 400, 200, 140, "Reception", CORAL),
             (405, 400, 200, 140, "Storage", GRAY)],
            [(15, 15, 190, 180, "Consult\nRoom 1", BLUE), (215, 15, 190, 180, "Consult\nRoom 2", BLUE),
             (415, 15, 190, 180, "Diagnostic &\nBlood Lab", LAVENDER), (15, 210, 290, 175, "Quiet Waiting\n& Play Zone", GOLD),
             (320, 210, 285, 175, "Physiotherapy &\nNurse Suite", SAGE), (15, 400, 200, 140, "Digital Check-in\n& Reception", CORAL),
             (405, 400, 200, 140, "On-site\nPharmacy", SAGE)],
        ),
    },
    "floor-train-station": {
        "title": "Central Rail Concourse modernisation",
        "description": "The floor plans show the concourse of Central Rail Station in 1995 and today.",
        "kind": "map",
        "themes": ["map", "transport", "architecture"],
        "render": lambda: _render_floorplan_map(
            "Central Rail Station Concourse (1995 vs Today)", "1995", "Today",
            [(15, 15, 590, 120, "Platforms 1 - 4 (Open Access)", SLATE),
             (15, 150, 210, 230, "Manual Ticket\nCounters", GOLD), (240, 150, 180, 230, "Waiting\nBenches", GRAY),
             (435, 150, 170, 230, "Left Luggage\n& Newsstand", BLUE), (15, 395, 205, 145, "Phone Boxes", GRAY),
             (400, 395, 205, 145, "Taxi Stand Desk", CORAL)],
            [(15, 15, 590, 120, "Platforms 1 - 4 (Automated Smart Gates)", BLUE),
             (15, 150, 185, 230, "Self-Service\nTicket Wall", GOLD), (215, 150, 205, 230, "Open Food Hall\n& Departure Boards", CORAL),
             (435, 150, 170, 230, "Cycle Hub &\nSmart Lockers", SAGE), (15, 395, 205, 145, "Passenger\nAssistance", LAVENDER),
             (400, 395, 205, 145, "Metro & Bus\nTransfer Link", BLUE)],
            "Station Plaza Entrance",
        ),
    },
    "floor-market-hall": {
        "title": "Victorian Covered Market Hall regeneration",
        "description": "The plans illustrate how the Victorian Covered Market Hall was transformed between 2000 and 2025.",
        "kind": "map",
        "themes": ["map", "heritage", "retail"],
        "render": lambda: _render_floorplan_map(
            "Victorian Covered Market Hall (2000 vs 2025)", "2000", "2025",
            [(15, 15, 290, 180, "Wholesale Produce\nStalls", SAGE), (320, 15, 285, 180, "Delivery Loading\nBay", GRAY),
             (15, 210, 290, 170, "Clothing & Hardware\nBays", GOLD), (320, 210, 285, 170, "Vacant Units", SLATE),
             (15, 395, 200, 145, "Market Office", GRAY), (405, 395, 200, 145, "Public Toilets", BLUE)],
            [(15, 15, 290, 180, "Local Farmers'\nFood Stalls", SAGE), (320, 15, 285, 180, "Street-Food\nKitchens", CORAL),
             (15, 210, 290, 170, "Independent Craft\n& Book Stalls", LAVENDER), (320, 210, 285, 170, "Communal Dining\n& Live Stage", GOLD),
             (15, 395, 200, 145, "Heritage Info\n& Zero-Waste Refill", SAGE), (405, 395, 200, 145, "Accessible\nRestrooms", BLUE)],
            "High Street Archway",
        ),
    },

    # River-Crossing Urban Redevelopment Maps
    "river-bridgeford": {
        "title": "Bridgeford market town expansion",
        "description": "The two maps illustrate the growth of Bridgeford between 1965 and 2020.",
        "kind": "map",
        "themes": ["map", "urban-planning", "transport"],
        "render": lambda: _render_river_town_map(
            "Growth of Bridgeford (1965 vs 2020)", "1965", "2020",
            [(15, 30, 235, 175, "Orchards", SAGE), (15, 345, 235, 190, "Small Market\nSquare", GOLD),
             (370, 30, 235, 175, "Farmland", SAGE), (370, 345, 235, 190, "Dairy Farm", SAGE)],
            [(15, 30, 235, 175, "West Residential\nEstate", GOLD), (15, 345, 235, 190, "Pedestrianised\nShopping Quarter", CORAL),
             (370, 30, 235, 175, "Secondary School\n& Clinic", BLUE), (370, 345, 235, 190, "Retail Park &\nRing Road", GRAY)],
            "River\nOuse",
        ),
    },
    "river-eco-district": {
        "title": "Northbank sustainable urban district plan",
        "description": "The plans show the Northbank industrial zone in 2015 and a proposed zero-carbon district for 2035.",
        "kind": "map",
        "themes": ["map", "sustainability", "urban-planning"],
        "render": lambda: _render_river_town_map(
            "Northbank District (2015 vs Proposed 2035)", "2015", "Proposed 2035",
            [(15, 30, 235, 175, "Diesel Bus\nDepot", GRAY), (15, 345, 235, 190, "Freight Storage\nYards", SLATE),
             (370, 30, 235, 175, "Surface Car\nParks", GRAY), (370, 345, 235, 190, "Old Power\nStation", SLATE)],
            [(15, 30, 235, 175, "Electric Tram &\nMobility Hub", BLUE), (15, 345, 235, 190, "Timber-Frame\nEco-Housing", SAGE),
             (370, 30, 235, 175, "Urban Farm &\nCommunity Park", SAGE), (370, 345, 235, 190, "District Heating\n& Arts Centre", CORAL)],
            "River\nTyne",
        ),
    },

    # Circular Biological / Ecological Life Cycles
    "cycle-frog": {
        "title": "Life cycle of a freshwater frog",
        "description": "The diagram shows the stages in the life cycle of a frog from egg to adult amphibian.",
        "kind": "process",
        "themes": ["process", "biology", "life-cycle"],
        "render": lambda: _render_cycle_process(
            "Life cycle of a freshwater frog", "Freshwater &\nLand Cycle",
            [("Frogspawn", "Eggs laid in still pond", BLUE),
             ("Embryo & Tadpole", "External gills · swims", SAGE),
             ("Tadpole with legs", "Hind legs develop first", GOLD),
             ("Froglet", "Lungs form · tail shrinks", CORAL),
             ("Adult frog", "Breathes air · reproduces", SAGE)],
        ),
    },
    "cycle-aluminium-can": {
        "title": "Closed-loop aluminium drink can recycling",
        "description": "The diagram shows how used aluminium beverage cans are recycled back into new cans within sixty days.",
        "kind": "process",
        "themes": ["process", "recycling", "sustainability"],
        "render": lambda: _render_cycle_process(
            "Closed-loop aluminium can recycling", "60-day\nclosed loop",
            [("Collection", "Kerbside & deposit bins", SAGE),
             ("Cleaning & shredding", "Paint stripped at 500°C", GRAY),
             ("Smelting furnace", "Melted at 700°C -> ingots", CORAL),
             ("Hot & cold rolling", "Thin aluminium sheets", GOLD),
             ("Can forming & retail", "Filled & sold to consumers", BLUE)],
        ),
    },

    # Converging Dual-Input Manufacturing Pipelines
    "dual-glass-bottles": {
        "title": "Virgin and recycled glass bottle manufacturing",
        "description": "The diagram shows how raw minerals and recycled glass cullet are combined to manufacture new glass bottles.",
        "kind": "process",
        "themes": ["process", "recycling", "manufacturing"],
        "render": lambda: _render_dual_input_process(
            "Glass bottle manufacturing from raw sand & cullet",
            [("Silica sand, soda\nash & limestone", GOLD), ("Dry batch\nweighing hopper", GRAY)],
            [("Sorted recycled\nbottles washed", BLUE), ("Crushed into\nclean cullet", SAGE)],
            [("Furnace melts\nbatch at 1,500°C", CORAL), ("Compressed air\nblow-moulding", GOLD), ("Annealing lehr\n& inspection", BLUE)],
            "Rejected cracked bottles return immediately to the cullet crusher",
        ),
    },
    "dual-biodiesel": {
        "title": "Waste cooking oil biodiesel production",
        "description": "The diagram shows how used vegetable oil and alcohol are combined chemically to produce biodiesel fuel.",
        "kind": "process",
        "themes": ["process", "energy", "chemistry"],
        "render": lambda: _render_dual_input_process(
            "Biodiesel production from waste cooking oil",
            [("Restaurant waste\noil collected", GOLD), ("Heated & filtered\nto remove solids", CORAL)],
            [("Methanol &\ncatalyst mixed", BLUE), ("Methoxide dosing\ntank", LAVENDER)],
            [("Transesterification\nreactor (60°C)", CORAL), ("Settling tank:\nfuel vs glycerine", GOLD), ("Water wash, dry\n& fuel storage", SAGE)],
            "Byproduct: crude glycerine is purified for soap and cosmetics manufacturing",
        ),
    },
    "dual-pasta": {
        "title": "Industrial dry pasta manufacturing",
        "description": "The diagram explains how durum wheat semolina and purified water are processed into packaged dry pasta.",
        "kind": "process",
        "themes": ["process", "food-production", "industry"],
        "render": lambda: _render_dual_input_process(
            "Industrial dry pasta manufacturing",
            [("Durum wheat\ncleaned & milled", GOLD), ("Coarse semolina\nsieved & graded", GOLD)],
            [("Filtered water\n(30% moisture)", BLUE), ("Vacuum mixing\nchamber", BLUE)],
            [("Bronze-die high-\npressure extrusion", CORAL), ("Controlled hot-air\ndrying tunnel", GOLD), ("Cooling, weighing\n& sealed cartons", SAGE)],
            "Moisture target: reduced from 30% to 12% for 24-month shelf stability",
        ),
    },
    "dual-artisan-cheese": {
        "title": "Commercial cheddar cheese production",
        "description": "The diagram shows how raw milk and bacterial starter cultures are processed into aged cheddar cheese.",
        "kind": "process",
        "themes": ["process", "food-production", "agriculture"],
        "render": lambda: _render_dual_input_process(
            "Commercial cheddar cheese production",
            [("Raw cow's milk\nchilled & tested", BLUE), ("Pasteurisation\nat 72°C (15 sec)", CORAL)],
            [("Lactic starter\nbacteria culture", SAGE), ("Coagulating\nrennet enzyme", LAVENDER)],
            [("Curd formation &\nwire-harp cutting", GOLD), ("Cheddaring, salt\n& mould pressing", GOLD), ("Ripening cellar\n(3-18 months)", SAGE)],
            "Byproduct: liquid whey is drained and spray-dried into protein powder",
        ),
    },

    # Layered Cross-Section Engineering & Natural Systems
    "xsec-sand-water-filter": {
        "title": "Slow bio-sand household drinking water filter",
        "description": "The diagram illustrates the structure and operation of a slow-sand filter used to purify untreated water.",
        "kind": "process",
        "themes": ["process", "water", "engineering"],
        "render": lambda: _render_cross_section_process(
            "Slow bio-sand household water filter",
            [("INLET RESERVOIR & BIOLOGICAL LAYER", BLUE), ("FINE SAND & CHARCOAL MEDIA", GOLD), ("COARSE GRAVEL & CLEAN OUTLET", GRAY)],
            [(260, 235, 260, 95, "Untreated river\nwater poured in", BLUE),
             (680, 235, 310, 95, "Diffuser plate slows flow;\nbio-layer traps bacteria", SAGE),
             (680, 450, 340, 105, "Fine quartz sand (40 cm) &\nactivated charcoal bed", GOLD),
             (680, 660, 340, 100, "Coarse gravel support\nprevents pipe clogging", SLATE),
             (1140, 450, 260, 100, "Clean drinking\nwater spout", SAGE)],
            [(395, 235, 520, 235), (680, 286, 680, 395), (680, 505, 680, 608), (852, 660, 1010, 470)],
            "Gravity-fed multi-media filtration with zero electricity · IELTS Atlas original diagram",
        ),
    },
    "xsec-biogas-digester": {
        "title": "Rural anaerobic biogas digester system",
        "description": "The diagram explains how an underground anaerobic digester converts farm waste into cooking gas and fertiliser.",
        "kind": "process",
        "themes": ["process", "agriculture", "energy"],
        "render": lambda: _render_cross_section_process(
            "Rural anaerobic biogas digester",
            [("SURFACE INLET, GAS PIPE & OUTLET", SAGE), ("SOIL INSULATION COVER", GOLD), ("SEALED UNDERGROUND DOME (35°C)", GRAY)],
            [(250, 235, 250, 95, "Animal manure &\nwater mixing pit", GOLD),
             (700, 660, 390, 110, "Anaerobic bacteria digest\nslurry (20-30 days)", CORAL),
             (700, 445, 300, 95, "Methane biogas collects\nin upper dome chamber", LAVENDER),
             (700, 235, 270, 90, "Gas pipe to kitchen\nstoves & lamps", BLUE),
             (1150, 445, 260, 105, "Nutrient-rich liquid\nfertiliser overflow", SAGE)],
            [(250, 286, 502, 650), (700, 602, 700, 495), (700, 395, 700, 282), (898, 650, 1020, 465)],
            "Renewable methane recovery plus odour-free crop fertiliser · IELTS Atlas original diagram",
        ),
    },
    "xsec-tidal-barrage": {
        "title": "Estuary tidal barrage hydroelectric system",
        "description": "The diagram shows how a tidal barrage across a river estuary uses rising and falling tides to generate electricity.",
        "kind": "process",
        "themes": ["process", "energy", "engineering"],
        "render": lambda: _render_cross_section_process(
            "Estuary tidal barrage power generation",
            [("BARRAGE ROADWAY & CONTROL HOUSE", GRAY), ("HIGH-TIDE BASIN vs LOW-TIDE SEA", WATER), ("SUBMERGED SLUICE & BULB TURBINE", BLUE)],
            [(280, 445, 270, 105, "Estuary basin traps\nhigh-tide water", BLUE),
             (720, 235, 290, 95, "Grid substation &\nsluice gate control", GOLD),
             (720, 660, 320, 105, "Ebb tide releases water\nthrough bulb turbine", CORAL),
             (1150, 445, 270, 105, "Water exits to\nopen low-tide sea", WATER)],
            [(418, 465, 558, 645), (720, 605, 720, 286), (882, 645, 1012, 465)],
            "Predictable twice-daily tidal head difference drives electricity output · IELTS Atlas original diagram",
        ),
    },

    # Multi-Stage Industrial & Food Production Serpentine Processes
    "proc-tea-leaves": {
        "title": "Commercial black tea leaf manufacturing",
        "description": "The diagram shows how freshly plucked tea leaves are processed into packaged black tea.",
        "kind": "process",
        "themes": ["process", "food-production", "agriculture"],
        "render": lambda: _render_serpentine_process(
            "Commercial black tea manufacturing",
            [("Pluck top two\nleaves & bud", SAGE), ("Withering troughs\n(warm air 16 hrs)", GOLD),
             ("Mechanical rolling\nbreaks leaf cells", CORAL), ("Oxidation room\n(leaves turn dark)", CORAL),
             ("Hot-air firing\nstops oxidation", GOLD), ("Vibrating mesh\nsize grading", GRAY),
             ("Tasting panel\nquality blend", LAVENDER), ("Foil-lined packing\n& export", BLUE)],
            "Broken fannings go to tea bags; whole rolled leaves are packed as loose-leaf tea",
        ),
    },
    "proc-wool-yarn": {
        "title": "Sheep fleece to knitted woollen garments",
        "description": "The diagram explains the stages in transforming raw sheep wool into finished yarn and garments.",
        "kind": "process",
        "themes": ["process", "textiles", "agriculture"],
        "render": lambda: _render_serpentine_process(
            "Wool processing from fleece to textiles",
            [("Spring shearing\nof sheep fleece", SAGE), ("Hot detergent\nscouring wash", BLUE),
             ("Hot-air drying\n& burr removal", GOLD), ("Carding drums\nalign fibres", GRAY),
             ("Combing into\nsoft wool tufts", LAVENDER), ("Spinning frames\ntwist into yarn", CORAL),
             ("Vat dyeing &\nwinding cones", BLUE), ("Weaving carpets\nor knitting clothes", SAGE)],
            "Natural lanolin wax recovered from wash water is refined for skincare products",
        ),
    },
    "proc-solar-panels": {
        "title": "Photovoltaic silicon solar panel assembly",
        "description": "The diagram illustrates the main stages in manufacturing a domestic photovoltaic solar panel.",
        "kind": "process",
        "themes": ["process", "technology", "energy"],
        "render": lambda: _render_serpentine_process(
            "Photovoltaic solar panel manufacturing",
            [("Quartz sand\nrefined to silicon", GRAY), ("Melted & pulled\ninto crystal ingot", CORAL),
             ("Diamond wire\nslices thin wafers", BLUE), ("Phosphorus doping\ncreates p-n cell", LAVENDER),
             ("Anti-reflective\ncoating & grid", BLUE), ("Solder 60 cells\ninto module", GOLD),
             ("Tempered glass &\nframe lamination", SLATE), ("Flash-light power\ntest & shipping", SAGE)],
            "Each laminated panel is certified for 25-year weather and hail durability",
        ),
    },
    "proc-algae-biofuel": {
        "title": "Microalgae aviation biofuel production",
        "description": "The diagram shows how microalgae grown in sunlight ponds are converted into renewable aviation biofuel.",
        "kind": "process",
        "themes": ["process", "energy", "biotechnology"],
        "render": lambda: _render_serpentine_process(
            "Microalgae renewable aviation biofuel",
            [("Algae cultivated\nin sunlit ponds", SAGE), ("CO2 from flue gas\nbubbled into pond", BLUE),
             ("Centrifuge harvests\nwet algae paste", GRAY), ("Cell disruption\nreleases lipid oil", GOLD),
             ("Solvent separates\ncrude algae oil", CORAL), ("Hydro-processing\nrefines jet fuel", CORAL),
             ("Aviation fuel\nblending & testing", LAVENDER), ("Low-carbon flights\n& fuel storage", BLUE)],
            "Protein-rich de-oiled algae cake is dried into sustainable aquaculture feed",
        ),
    },
}


def add_phase910_academic_visuals(root, tables, write: bool) -> dict[str, int]:
    """Append the original Phase 9.10 visuals."""
    src = "atlas-academic"
    existing_sources = {row[0] for row in tables["sources"]}
    if src not in existing_sources:
        tables["sources"].append(
            (src, "IELTS Atlas", "Original illustrated practice for family use", None)
        )
    added = {"map": 0, "process": 0}
    for key, spec in PHASE910_TASKS.items():
        raw = spec["render"]()
        h = hashlib.sha256(raw).hexdigest()
        rel = f"{h[:2]}/{h}.png"
        target = root / "assets" / rel
        if write:
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                tmp = target.with_suffix(".partial")
                tmp.write_bytes(raw)
                tmp.replace(target)
            elif target.read_bytes() != raw:
                raise ValueError(f"Visual mismatch for {key}")
        body = (
            spec["description"]
            + "\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words."
        )
        pid = f"atlas-academic-p910-{key}-v1"
        themes = spec.get("themes", [spec["kind"]])
        tables["assets"].append((h, rel, len(raw), "image/png", None, "file", []))
        tables["documents"].append(
            (h, src, "practice", h, "IELTS Atlas original", f"{key}.png", None)
        )
        tables["canonical"].append((pid, body))
        tables["identities"].append((pid, "prompts"))
        tables["prompts"].append(
            (
                pid,
                pid,
                src,
                pid,
                "original",
                "Academic Writing Task 1",
                "writing",
                "Academic",
                1,
                spec["kind"],
                True,
                spec["kind"],
                h,
                None,
                None,
                None,
                themes,
                [],
                [spec["kind"]],
                spec["title"],
                body,
                [],
            )
        )
        added[spec["kind"]] += 1
    return added
