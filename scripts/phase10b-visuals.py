"""Emit private v1 metadata from original renderer arguments. Never transcribe pixels."""
import hashlib
import json
import sys
from unittest.mock import patch

from knowledge import visuals, visuals_academic as originals, visuals_academic_phase910 as later


def process(title, steps, loop_back=False, branch_note=None):
    direction = "In stage number order" + (", returning to stage 1" if loop_back else "")
    if branch_note:
        direction += ". " + branch_note
    return {"kind": "process", "direction": direction, "stages": [label for label, _ in steps]}


def plan(title, left_label, right_label, left_boxes, right_boxes, road_label, footer_note=None):
    # Original schematic uses a north arrow and a horizontal road from y=245 to y=295.
    relations = []
    for period, boxes in [(left_label, left_boxes), (right_label, right_boxes)]:
        for x, y, w, h, label, _ in boxes:
            name = f"{period}: {label}"
            if y + h // 2 < 245:
                relations.append([name, "north of", road_label])
            elif y - h // 2 > 295:
                relations.append([name, "south of", road_label])
            for x2, y2, w2, _, other, _ in boxes:
                if y == y2 and x + w // 2 < x2 - w2 // 2:
                    relations.append([name, "west of", f"{period}: {other}"])
    return {"kind": "map", "periods": [left_label, right_label], "relationships": relations}


def records(version):
    for key, spec in originals.EXTRA_TASKS.items():
        image = spec["render"]()
        with patch.object(originals, "_render_process", process), patch.object(
            originals, "_render_before_after_map", plan
        ):
            data = spec["render"]()
        yield dict(v=1, origin="atlas-academic", version=version, promptId=f"atlas-academic-{key}-v1",
                   sha256=hashlib.sha256(image).hexdigest(), verifiedBy="original-renderer-v1", data=data)


    for key, spec in later.PHASE910_TASKS.items():
        image = spec["render"]()
        with patch.multiple(later, _render_floorplan_map=layout, _render_island_map=island,
                            _render_river_town_map=river, _render_cycle_process=cycle,
                            _render_dual_input_process=merge, _render_cross_section_process=section,
                            _render_serpentine_process=lambda title, steps, note: process(title, steps, False, note)):
            data = spec["render"]()
        yield dict(v=1, origin="atlas-academic", version=version, promptId=f"atlas-academic-p910-{key}-v1",
                   sha256=hashlib.sha256(image).hexdigest(), verifiedBy="original-renderer-v1", data=data)
    for key, data in FIRST.items():
        yield dict(v=1, origin="atlas-academic", version=version, promptId=f"atlas-academic-{key}-v1",
                   sha256=hashlib.sha256(visuals.render(key)).hexdigest(), verifiedBy="original-renderer-v1", data=data)


def layout(title, a, b, left, right, entrance="Main Entrance", *, centre=False):
    relations = []
    for period, boxes in [(a, left), (b, right)]:
        for x, y, w, h, label, _ in boxes:
            # Diagram-relative coordinates only. Floor plans have no compass.
            cx, cy = (x, y) if centre else (x + w // 2, y + h // 2)
            relations.append([f"{period}: {label}", "centre in drawing pixels from panel top left (x right, y down)", f"{cx}, {cy}"])
        if entrance:
            relations.append([period, "bottom centre", entrance])
    return dict(kind="map", periods=[a, b], relationships=relations)


def island(title, a, b, left, right, coast):
    data = layout(title, a, b, left, right, None, centre=True)
    data["relationships"].extend([["Beach", "on", "western coast"], ["Both panels", "coast note", coast]])
    return data


def river(title, a, b, left, right, name):
    data = layout(title, a, b, left, right, None)
    data["relationships"].extend([["Bridge", "crosses", name], [name, "runs through", "centre of both panels"]])
    return data


def cycle(title, centre, stages):
    return dict(kind="process", stages=[f"{name} ({detail})" for name, detail, _ in stages],
                direction=f"Clockwise cycle returning to stage 1. {centre}")


def merge(title, top, bottom, merged, note):
    assert len(top) == len(bottom) == 2 and len(merged) == 3
    return dict(kind="process", stages=[label for label, _ in top + bottom + merged],
                direction=f"Parallel 1→2 and 3→4 converge at 5→6→7. {note}")


def section(title, layers, nodes, arrows, footer):
    # Only accept explicit source-arrow endpoints adjacent to a unique node boundary.
    def node(x, y):
        indices = [i for i, (cx, cy, w, h, _, _) in enumerate(nodes, 1)
                   if abs(cx-x) <= w/2+8 and abs(cy-y) <= h/2+8]
        if len(indices) != 1:
            raise ValueError("Ambiguous arrow")
        return indices[0]
    edges = [f"{node(x,y)}→{node(u,v)}" for x, y, u, v in arrows]
    return dict(kind="process", stages=[n[4] for n in nodes], direction="Arrow endpoints by node number: " + ", ".join(edges))


# Direct transcription of the labelled boxes and arrows in the first five Atlas renderer branches.
FIRST = {
    "island": dict(kind="map", periods=[], relationships=[
        ["Site A", "west of", "Site B"], ["Site B", "north of", "Hotel"],
        ["Village", "north of", "Coastal road"], ["Pier", "west of", "Bird reserve"],
        ["Both proposed sites", "north of", "Coastal road"]]),
    "depots": dict(kind="map", periods=["1990", "Today"], relationships=[
        ["Station", "above Station Road on left in", "both panels"],
        ["1990 car park", "replaced by", "bus bays"],
        ["1990 freight depot", "replaced by", "apartments on left and public park on right"],
        ["Railway line", "below", "both layouts"]]),
    "return": dict(kind="process", stages=["Bottles collected", "Glass inspected", "Damaged glass",
                   "Melt and mould", "Wash and refill", "Delivery to shops"],
                   direction="1→2→3→4→5→6→1. Intact bottles go directly from 2 to 5."),
    "water": dict(kind="process", stages=["Rain from roofs", "Storage tank", "Sand filter", "Irrigation",
                  "UV treatment", "Indoor supply"], direction="1→2→3 branches to 4 or 5→6"),
    "cane": dict(kind="process", stages=["Harvest cane", "Crush stalks", "Filter juice",
                 "Heat to form syrup", "Cool and crystallise", "Separate crystals"], direction="1→2→3→4→5→6"),
}


if __name__ == "__main__":
    json.dump(list(records(sys.argv[1])), sys.stdout)
