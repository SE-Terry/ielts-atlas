"""Original, fictional Academic Writing Task 1 visual diversity expansion (Phase 9.8C).

Adds 8 genuinely distinct schematic map tasks and 8 genuinely distinct schematic process
diagrams while preserving Codex's visuals.py and all existing canonical IDs unchanged.
"""

from __future__ import annotations

import hashlib
import io
import math

from PIL import Image, ImageDraw, ImageFont

INK = "#163a37"
PAPER = "#fffdf8"
BLUE = "#c9e6ef"
SAGE = "#d3e9d4"
GOLD = "#ffe1a0"
CORAL = "#f7d6cc"
GRAY = "#e7e8e3"


def _font(size: int, bold: bool = False):
    return ImageFont.truetype(
        "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size
    )


def _render_before_after_map(
    title: str,
    left_label: str,
    right_label: str,
    left_boxes: list[tuple[int, int, int, int, str, str]],
    right_boxes: list[tuple[int, int, int, int, str, str]],
    road_label: str,
    footer_note: str = "Schematic plan · not to scale",
) -> bytes:
    image = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(image)

    def text(x, y, label, size=24, bold=False):
        d.multiline_text(
            (x, y), label, font=_font(size, bold), anchor="mm", align="center", fill=INK
        )

    def box(x, y, w, h, label, color=GRAY):
        d.rounded_rectangle(
            (x - w // 2, y - h // 2, x + w // 2, y + h // 2), 10, color, INK, 3
        )
        text(x, y, label, 22, False)

    text(720, 62, title, 42, True)
    d.line((60, 112, 1380, 112), INK, 3)

    for offset, yr, boxes in [
        (0, left_label, left_boxes),
        (690, right_label, right_boxes),
    ]:
        text(offset + 375, 162, yr, 32, True)
        x0 = offset + 70
        d.rectangle((x0, 210, x0 + 610, 760), GRAY, INK, 3)
        # Central road / corridor band
        d.rectangle((x0, 455, x0 + 610, 505), PAPER, INK, 2)
        text(x0 + 305, 480, road_label, 20, True)
        for bx, by, bw, bh, lbl, col in boxes:
            box(x0 + bx, 210 + by, bw, bh, lbl, col)

    # Compass north arrow
    d.line((1395, 295, 1395, 220), INK, 4)
    d.polygon([(1395, 210), (1385, 232), (1405, 232)], INK)
    text(1395, 190, "N", 24, True)
    text(720, 832, footer_note, 21, False)

    out = io.BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


def _render_process(
    title: str,
    steps: list[tuple[str, str]],
    loop_back: bool = False,
    branch_note: str | None = None,
) -> bytes:
    """Render a clean 6- or 8-stage horizontal serpentine process flow diagram."""
    image = Image.new("RGB", (1440, 880), PAPER)
    d = ImageDraw.Draw(image)

    def text(x, y, label, size=24, bold=False):
        d.multiline_text(
            (x, y), label, font=_font(size, bold), anchor="mm", align="center", fill=INK
        )

    def arrow(x, y, u, v):
        a = math.atan2(v - y, u - x)
        d.line((x, y, u, v), INK, 5)
        d.polygon(
            [(u, v)]
            + [
                (u - 18 * math.cos(a + t), v - 18 * math.sin(a + t))
                for t in (-0.48, 0.48)
            ],
            INK,
        )

    text(720, 62, title, 42, True)
    d.line((60, 112, 1380, 112), INK, 3)

    n = len(steps)
    top_n = (n + 1) // 2
    bot_n = n - top_n
    bw = 280 if top_n == 4 else 350
    bh = 150
    top_xs = [int(190 + i * ((1440 - 380) / max(1, top_n - 1))) for i in range(top_n)]
    bot_xs = [int(190 + i * ((1440 - 380) / max(1, bot_n - 1))) for i in range(bot_n)]
    bot_xs.reverse()

    coords: list[tuple[int, int]] = [(x, 290) for x in top_xs] + [(x, 620) for x in bot_xs]

    for idx, ((lbl, col), (cx, cy)) in enumerate(zip(steps, coords), 1):
        d.rounded_rectangle(
            (cx - bw // 2, cy - bh // 2, cx + bw // 2, cy + bh // 2), 14, col, INK, 3
        )
        text(cx, cy - bh // 2 + 22, f"Stage {idx}", 18, True)
        text(cx, cy + 12, lbl, 22, False)

    # Arrows along top row
    for i in range(top_n - 1):
        arrow(top_xs[i] + bw // 2 + 6, 290, top_xs[i + 1] - bw // 2 - 6, 290)
    # Turn down on the right
    arrow(top_xs[-1], 290 + bh // 2 + 6, bot_xs[0], 620 - bh // 2 - 6)
    # Arrows right-to-left along bottom row
    for i in range(bot_n - 1):
        arrow(bot_xs[i] - bw // 2 - 6, 620, bot_xs[i + 1] + bw // 2 + 6, 620)
    if loop_back:
        arrow(bot_xs[-1], 620 - bh // 2 - 6, top_xs[0], 290 + bh // 2 + 6)
        text(bot_xs[-1] - 10, 455, "Cycle repeats", 20, True)
    if branch_note:
        text(720, 455, branch_note, 22, False)

    text(720, 832, "Process overview · IELTS Atlas original diagram", 20, False)
    out = io.BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


EXTRA_TASKS: dict[str, dict] = {
    # --- 8 Distinct Maps ---
    "harbour": {
        "title": "Riverton Harbour redevelopment",
        "description": "The two maps show how Riverton Harbour changed between 1995 and 2025.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Riverton Harbour redevelopment",
            "1995",
            "2025",
            [
                (155, 120, 250, 140, "Fishing docks", BLUE),
                (455, 120, 240, 140, "Cargo warehouses", GOLD),
                (155, 420, 250, 150, "Boat repair yard", GRAY),
                (455, 420, 240, 150, "Open gravel lot", SAGE),
            ],
            [
                (155, 120, 250, 140, "Passenger marina", BLUE),
                (455, 120, 240, 140, "Waterfront cafes\n& gallery", CORAL),
                (155, 420, 250, 150, "Apartments", GOLD),
                (455, 420, 240, 150, "Coastal boardwalk\n& park", SAGE),
            ],
            "Harbour Promenade",
        ),
    },
    "campus": {
        "title": "Northfield University campus changes",
        "description": "The plans illustrate developments on the Northfield University campus between 2000 and today.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Northfield University campus changes",
            "2000",
            "Today",
            [
                (155, 120, 245, 140, "Main Library", BLUE),
                (455, 120, 245, 140, "Staff car park", GRAY),
                (155, 420, 245, 150, "Science block", GOLD),
                (455, 420, 245, 150, "Sports fields", SAGE),
            ],
            [
                (155, 120, 245, 140, "Extended Library\n& Digital Hub", BLUE),
                (455, 120, 245, 140, "Student Union &\nBike Hub", CORAL),
                (155, 420, 245, 150, "Engineering &\nRobotics Wing", GOLD),
                (455, 420, 245, 150, "Indoor Sports Centre\n& Lawn", SAGE),
            ],
            "Central Pedestrian Spine",
        ),
    },
    "museum": {
        "title": "Maritime Museum ground-floor renovation",
        "description": "The floor plans show the ground floor of the City Maritime Museum before and after renovation.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Maritime Museum ground-floor renovation",
            "Before renovation",
            "After renovation",
            [
                (155, 120, 250, 140, "Storage rooms", GRAY),
                (455, 120, 240, 140, "Ship models hall", BLUE),
                (155, 420, 250, 150, "Ticket desks &\ncloakroom", GOLD),
                (455, 420, 240, 150, "Temporary gallery", SAGE),
            ],
            [
                (155, 120, 250, 140, "Interactive Ocean\nLab", BLUE),
                (455, 120, 240, 140, "Main Vessel Atrium", BLUE),
                (155, 420, 250, 150, "Open Welcome Lobby\n& Museum Shop", CORAL),
                (455, 420, 240, 150, "Auditorium &\nFamily Cafe", GOLD),
            ],
            "Central Exhibition Corridor",
        ),
    },
    "library": {
        "title": "Greenfield Public Library redesign",
        "description": "The diagrams compare the layout of Greenfield Public Library in 2010 and the present day.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Greenfield Public Library redesign",
            "2010",
            "Present",
            [
                (155, 120, 245, 140, "Reference stacks", GOLD),
                (455, 120, 245, 140, "Newspaper reading\nroom", GRAY),
                (155, 420, 245, 150, "Issue counter", BLUE),
                (455, 420, 245, 150, "Children's corner", SAGE),
            ],
            [
                (155, 120, 245, 140, "Quiet study pods\n& stacks", GOLD),
                (455, 120, 245, 140, "Community Makerspace\n& Seminar Room", CORAL),
                (155, 420, 245, 150, "Self-checkout &\nHelp Kiosk", BLUE),
                (455, 420, 245, 150, "Expanded Youth &\nStorytelling Zone", SAGE),
            ],
            "Accessible Main Concourse",
        ),
    },
    "village": {
        "title": "Oakhaven Village growth",
        "description": "The maps illustrate the expansion of Oakhaven Village between 1980 and 2020.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Oakhaven Village growth",
            "1980",
            "2020",
            [
                (155, 120, 245, 140, "Dairy farmland", SAGE),
                (455, 120, 245, 140, "Orchards", SAGE),
                (155, 420, 245, 150, "Village cottages\n& post office", GOLD),
                (455, 420, 245, 150, "Woodland", SAGE),
            ],
            [
                (155, 120, 245, 140, "North Housing Estate", GOLD),
                (455, 120, 245, 140, "Primary School &\nClinic", BLUE),
                (155, 420, 245, 150, "High Street Shops\n& Supermarket", CORAL),
                (455, 420, 245, 150, "Protected Nature\nReserve", SAGE),
            ],
            "Oakhaven Bypass Road",
        ),
    },
    "airport": {
        "title": "Eastgate Regional Airport terminal expansion",
        "description": "The plans show the current layout of Eastgate Regional Airport and proposed changes for next year.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Eastgate Regional Airport terminal expansion",
            "Current layout",
            "Planned expansion",
            [
                (155, 120, 245, 140, "Gates 1-4\n(walkway)", BLUE),
                (455, 120, 245, 140, "Open tarmac apron", GRAY),
                (155, 420, 245, 150, "Check-in hall", GOLD),
                (455, 420, 245, 150, "Single cafe &\nwaiting lounge", CORAL),
            ],
            [
                (155, 120, 245, 140, "Gates 1-6\n(skybridges)", BLUE),
                (455, 120, 245, 140, "New East Pier\nGates 7-12", BLUE),
                (155, 420, 245, 150, "Automated Bag Drop\n& Fast-Track Security", GOLD),
                (455, 420, 245, 150, "Retail Concourse &\nRail Link Station", SAGE),
            ],
            "Security & Concourse Spine",
        ),
    },
    "park": {
        "title": "Willowbrook Lakeside Park transformation",
        "description": "The maps show changes made to Willowbrook Lakeside Park between 1990 and today.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "Willowbrook Lakeside Park transformation",
            "1990",
            "Today",
            [
                (155, 120, 245, 140, "Boating lake", BLUE),
                (455, 120, 245, 140, "Unused marshland", SAGE),
                (155, 420, 245, 150, "Tennis courts", GOLD),
                (455, 420, 245, 150, "Coach car park", GRAY),
            ],
            [
                (155, 120, 245, 140, "Boating lake &\nKayak Jetty", BLUE),
                (455, 120, 245, 140, "Wetland Bird Hide\n& Timber Trail", SAGE),
                (155, 420, 245, 150, "Outdoor Amphitheatre\n& Play Area", CORAL),
                (455, 420, 245, 150, "Visitor Eco-Centre\n& Cycle Park", GOLD),
            ],
            "Lakeside Cycle & Footpath",
        ),
    },
    "school": {
        "title": "St Jude Secondary School site redevelopment",
        "description": "The two maps show how the grounds of St Jude Secondary School changed between 2005 and 2025.",
        "kind": "map",
        "render": lambda: _render_before_after_map(
            "St Jude Secondary School site redevelopment",
            "2005",
            "2025",
            [
                (155, 120, 245, 140, "Old classroom huts", GRAY),
                (455, 120, 245, 140, "Assembly hall", GOLD),
                (155, 420, 245, 150, "Open tarmac yard", GRAY),
                (455, 420, 245, 150, "Football pitch", SAGE),
            ],
            [
                (155, 120, 245, 140, "Two-storey STEM\nTeaching Block", BLUE),
                (455, 120, 245, 140, "Performing Arts\nHall & Studios", CORAL),
                (155, 420, 245, 150, "Landscaped Courtyard\n& Solar Canopy", GOLD),
                (455, 420, 245, 150, "All-weather Pitch\n& Running Track", SAGE),
            ],
            "School Entrance Drive",
        ),
    },
    # --- 8 Distinct Processes ---
    "compost": {
        "title": "Municipal organic waste composting cycle",
        "description": "The diagram shows how municipal organic waste is converted into agricultural compost.",
        "kind": "process",
        "render": lambda: _render_process(
            "Municipal organic waste composting cycle",
            [
                ("Kerbside food &\ngarden collection", SAGE),
                ("Magnetic & manual\ncontamination sorting", GRAY),
                ("Mechanical shredding\nto uniform chips", GOLD),
                ("Aerated windrows\n(60°C for 6 weeks)", CORAL),
                ("Fine rotary mesh\nscreening", BLUE),
                ("Bagging & farm\nsoil distribution", SAGE),
            ],
            loop_back=True,
        ),
    },
    "paper": {
        "title": "Office paper recycling process",
        "description": "The diagram illustrates the stages involved in recycling used office paper into new sheets.",
        "kind": "process",
        "render": lambda: _render_process(
            "Office paper recycling process",
            [
                ("Collection &\ngrade sorting", GRAY),
                ("Pulping with warm\nwater & agitators", BLUE),
                ("Screening staples,\nglue & plastics", GOLD),
                ("Flotation de-inking\nwith air bubbles", BLUE),
                ("Hydrogen peroxide\nbrightening", CORAL),
                ("Pressing, drying &\nre-rolling sheets", SAGE),
            ],
        ),
    },
    "solar": {
        "title": "Passive solar domestic water heating system",
        "description": "The diagram shows how a roof-mounted solar collector heats water for household use.",
        "kind": "process",
        "render": lambda: _render_process(
            "Passive solar domestic water heating system",
            [
                ("Cold mains water\nenters lower tank", BLUE),
                ("Fluid circulates to\nroof collector panel", GOLD),
                ("Sunlight heats\ncopper absorber tubes", CORAL),
                ("Heated fluid flows\nto coil exchanger", GOLD),
                ("Thermal transfer\nwarms stored water", CORAL),
                ("Hot water supplied\nto household taps", SAGE),
            ],
            loop_back=True,
            branch_note="Backup electric element activates only on overcast days",
        ),
    },
    "desalination": {
        "title": "Coastal seawater desalination plant",
        "description": "The diagram shows the process by which seawater is turned into drinking water at a coastal plant.",
        "kind": "process",
        "render": lambda: _render_process(
            "Coastal seawater desalination plant",
            [
                ("Submerged offshore\nintake screen", BLUE),
                ("Multi-media sand &\ncarbon pre-filtration", GRAY),
                ("High-pressure pumps\n(60 bar)", GOLD),
                ("Reverse-osmosis\nmembrane banks", BLUE),
                ("Mineral rebalancing\n& UV disinfection", SAGE),
                ("Municipal reservoir\n& pipe distribution", SAGE),
            ],
            branch_note="Concentrated brine is diluted and returned via deep offshore diffuser",
        ),
    },
    "coffee": {
        "title": "Commercial coffee bean processing",
        "description": "The diagram illustrates the main stages in producing packaged roasted coffee from harvested cherries.",
        "kind": "process",
        "render": lambda: _render_process(
            "Commercial coffee bean processing",
            [
                ("Hand-picking ripe\nred coffee cherries", CORAL),
                ("Pulping & 24-hour\nfermentation wash", BLUE),
                ("Sun-drying beans\non raised patios", GOLD),
                ("Dry milling to\nremove parchment", GRAY),
                ("Drum roasting at\n200°C & cooling", CORAL),
                ("Grinding, valve-bag\nsealing & export", SAGE),
            ],
        ),
    },
    "bricks": {
        "title": "Industrial clay brick manufacturing",
        "description": "The diagram shows the stages in manufacturing clay bricks for the building industry.",
        "kind": "process",
        "render": lambda: _render_process(
            "Industrial clay brick manufacturing",
            [
                ("Excavator digs\nraw clay deposit", GRAY),
                ("Metal roller crushes\nclay with sand/water", GOLD),
                ("Wire cutter shapes\nuniform clay blocks", BLUE),
                ("Drying oven removes\nmoisture (24-48 hrs)", GOLD),
                ("Tunnel kiln firing\n(870°C to 1,300°C)", CORAL),
                ("Cooling chamber,\nstacking & delivery", SAGE),
            ],
        ),
    },
    "hydro": {
        "title": "Pumped-storage hydroelectric power generation",
        "description": "The diagram explains how a pumped-storage hydroelectric station generates and stores electricity.",
        "kind": "process",
        "render": lambda: _render_process(
            "Pumped-storage hydroelectric power generation",
            [
                ("Daytime peak demand:\nupper reservoir opens", BLUE),
                ("Water rushes down\nsteel penstock pipe", BLUE),
                ("Reversible turbine\nspins generator", GOLD),
                ("Transformer steps up\nvoltage to grid", CORAL),
                ("Water collects in\nlower holding basin", BLUE),
                ("Off-peak night power\npumps water back up", SAGE),
            ],
            loop_back=True,
        ),
    },
    "chocolate": {
        "title": "From cocoa pods to liquid chocolate",
        "description": "The diagram illustrates how harvested cocoa pods are processed into liquid chocolate.",
        "kind": "process",
        "render": lambda: _render_process(
            "From cocoa pods to liquid chocolate",
            [
                ("Harvest ripe pods\n& split for white beans", SAGE),
                ("Ferment under banana\nleaves for 5-7 days", GOLD),
                ("Spread beans to dry\nin direct sunlight", GOLD),
                ("Roast dried beans\nat 120-150°C", CORAL),
                ("Crack & winnow\nshells from nibs", GRAY),
                ("Grind inner nibs\ninto liquid chocolate", CORAL),
            ],
        ),
    },
}


def add_extra_academic_visuals(root, tables, write: bool) -> None:
    """Append the 16 original Academic Writing Task 1 visuals to publish tables."""
    src = "atlas-academic"
    existing_sources = {row[0] for row in tables["sources"]}
    if src not in existing_sources:
        tables["sources"].append(
            (src, "IELTS Atlas", "Original illustrated practice for family use", None)
        )
    for key, spec in EXTRA_TASKS.items():
        raw = spec["render"]()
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
                raise ValueError(f"Visual mismatch for {key}")
        body = (
            spec["description"]
            + "\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words."
        )
        pid = f"atlas-academic-{key}-v1"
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
                [spec["kind"]],
                [],
                [spec["kind"]],
                spec["title"],
                body,
                [],
            )
        )
