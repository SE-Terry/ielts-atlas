"""Page ranges refer to the supplied official papers, including their covers."""

import re

from ielts_kb.normalization import digest
from ielts_kb.schemas.resources import Group, Section


def uid(*parts):
    return digest(str(parts).encode())


def reference(item, page, tag):
    return {
        "id": uid(item["origin"], page, tag),
        "source": item["source"],
        "origin": item["origin"],
        "asset": item["sha256"],
        "page": page,
    }


def read_key(pages):
    answers = {}
    for p in pages:
        for line in p.splitlines():
            if not re.match(r"^\s*\d+\s+\S", line):
                continue
            cells = re.split(r"(?<=\S)\s{3,}(?=\d{2}\s{2,}\S)", line.strip())
            for cell in cells:
                n, value = cell.strip().split(maxsplit=1)
                answers[int(n)] = value
    return answers


# (first page, last page, question groups). Passage and questions sometimes interleave.
PAPERS = {
    "reading-gt-3": [
        (
            2,
            7,
            [(1, 6, "TFNG"), (7, 11, "short answer"), (12, 14, "sentence completion")],
        ),
        (8, 11, [(15, 20, "YNNG"), (21, 27, "table")]),
        (
            12,
            14,
            [
                (28, 33, "sentence completion"),
                (34, 39, "headings"),
                (40, 40, "short answer"),
            ],
        ),
    ],
    "reading-gt-2": [
        (
            2,
            6,
            [
                (1, 5, "short answer"),
                (6, 10, "matching"),
                (11, 14, "sentence completion"),
            ],
        ),
        (7, 10, [(15, 20, "TFNG"), (21, 27, "table")]),
        (11, 13, [(28, 32, "table"), (33, 40, "TFNG")]),
    ],
    "reading-ac-1": [
        (2, 5, [(1, 6, "matching sentence endings"), (7, 13, "sentence completion")]),
        (
            6,
            10,
            [
                (14, 18, "headings"),
                (19, 26, "matching features"),
                (27, 27, "multiple choice"),
            ],
        ),
        (
            11,
            14,
            [
                (28, 32, "TFNG"),
                (33, 36, "matching"),
                (37, 39, "diagram"),
                (40, 40, "short answer"),
            ],
        ),
    ],
    "reading-ac-2": [
        (2, 4, [(1, 6, "TFNG"), (7, 13, "sentence completion")]),
        (
            5,
            9,
            [
                (14, 17, "matching information"),
                (18, 22, "TFNG"),
                (23, 26, "matching features"),
            ],
        ),
        (10, 14, [(27, 31, "multiple choice"), (32, 35, "TFNG"), (36, 40, "summary")]),
    ],
}
AUDIO = [
    (3, 4, 7, 1, 8),
    (8, 9, 10, 9, 10),
    (11, 12, 13, 11, 16),
    (14, 15, 17, 27, 30),
    (18, 19, 21, 21, 25),
    (22, 23, 25, 1, 4),
    (26, 27, 28, 11, 15),
    (29, 31, 33, 11, 20),
]


def numbered(text):
    key = re.split(r"Words in brackets|Page \d+ of", text)[0]
    result = {}
    hits = list(re.finditer(r"(?m)^\s*(\d+)\.?(?:\s*&\s*(\d+))?[ \t]+", key))
    for i, m in enumerate(hits):
        value = key[
            m.end() : hits[i + 1].start() if i + 1 < len(hits) else None
        ].strip()
        for n in range(int(m[1]), int(m[2] or m[1]) + 1):
            result[n] = value
    return result


def add_group(out, section, span, kind, text, answers):
    a, b = span
    ready = bool(
        text.strip()
        and (section.passage or (section.audio and section.transcript))
        and all(answers.get(n) for n in range(a, b + 1))
    )
    g = Group(
        id=uid(section.id, a, b),
        section_id=section.id,
        instructions_and_items=text,
        kind=kind,
        first=a,
        last=b,
        ready=ready,
    )
    out["groups"].append(g.model_dump())
    for n in range(a, b + 1):
        out["items"].append(
            {
                "id": uid(g.id, n),
                "group_id": g.id,
                "number": n,
                "answer": answers.get(n),
                "explanation": None,
            }
        )
    return ready


def exams(out, docs, pages):
    for name, ranges in PAPERS.items():
        item = docs.get(("idp", name + "-paper"))
        key = docs.get(("idp", name + "-key"))
        if not item or not key:
            continue
        area = "Academic Reading" if "-ac-" in name else "General Training Reading"
        ps = pages[item["sha256"]]
        kp = pages[key["sha256"]]
        ans = read_key(kp)
        if name == "reading-gt-3" and 8 in ans and "2017/January 7th" in kp[0]:
            ans[8] += " 2017/January 7th"
        if name == "reading-ac-1" and 40 in ans and "order)" in kp[-1]:
            ans[40] += " order)"
        tid = uid(name)
        checks = []
        for first, last, groups in ranges:
            block = "\n".join(ps[first - 1 : last])
            section = Section(
                **reference(item, first, name),
                test_id=tid,
                area=area,
                end_page=last,
                passage=block,
                key_asset=key["sha256"],
                key_text="\n".join(kp),
            )
            out["sections"].append(section.model_dump())
            starts = []
            for a, b, _ in groups:
                m = re.search(
                    rf"(?im)^\s*Questions?\s*{a}"
                    + (rf"\s*[-–]\s*{b}\b" if a != b else r"\b"),
                    block,
                )
                starts.append(m.start() if m else None)
            for i, (a, b, kind) in enumerate(groups):
                text = (
                    block[starts[i] : starts[i + 1] if i + 1 < len(groups) else None]
                    if starts[i] is not None
                    else ""
                )
                checks.append(add_group(out, section, (a, b), kind, text, ans))
        out["tests"].append(
            {
                "id": tid,
                "source": "idp",
                "area": area,
                "asset": item["sha256"],
                "name": name,
                "complete": all(checks) and len(ans) == 40,
            }
        )
    item = docs.get(("ielts", "listening"))
    if item:
        ps = pages[item["sha256"]]
        for i, (first, start, end, a, b) in enumerate(AUDIO, 1):
            audio = docs.get(("ielts", f"listening-{i}"), {}).get("sha256")
            s = Section(
                **reference(item, first, i),
                area="Listening",
                end_page=end,
                transcript="\n".join(ps[start - 1 : end - 1]),
                audio=audio,
                key_asset=item["sha256"],
                key_text=ps[end - 1],
            )
            out["sections"].append(s.model_dump())
            add_group(
                out,
                s,
                (a, b),
                ps[first - 1].splitlines()[0],
                "\n".join(ps[first - 1 : start - 1]),
                numbered(s.key_text),
            )
    for name, ends in [
        ("academic-reading", [5, 8, 11, 14, 18, 22, 26, 29, 33, 37, 40, 43, 46]),
        ("general-reading", [5, 9, 12, 16, 19, 22, 25, 27, 30, 33]),
    ]:
        item = docs.get(("ielts", name))
        if not item:
            continue
        ps = pages[item["sha256"]]
        first = 3
        for end in ends:
            block = "\n".join(ps[first - 1 : end - 1])
            s = Section(
                **reference(item, first, name),
                area="Academic Reading"
                if name.startswith("academic")
                else "General Training Reading",
                end_page=end,
                passage=block,
                key_asset=item["sha256"],
                key_text=ps[end - 1],
            )
            out["sections"].append(s.model_dump())
            answers = numbered(s.key_text)
            if answers:
                add_group(
                    out,
                    s,
                    (min(answers), max(answers)),
                    block.splitlines()[0],
                    block,
                    answers,
                )
            first = end + 1
