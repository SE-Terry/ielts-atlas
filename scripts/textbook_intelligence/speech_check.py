"""Confirm the publisher script printed for a recording against what is actually said in it.

The scripts are cut into tracks by reading track numbers from OCR text. A misread or missed number
gives one recording its neighbour's words. Here the first words heard in each recording (made
locally by speech recognition, see `recording-openings.json`) decide: a script that does not contain
them is not shown, and a script that was merged into a neighbour's is cut out again at the point
where the recording starts. Speech recognition only chooses between publisher texts; its own words
are never published.
"""

from __future__ import annotations

import re
from collections.abc import Hashable
from typing import Any

CONFIRMED = 0.15  # share of heard three-word runs that must be in the recording's own script
FOUND = 0.35  # stricter when the words are looked for in another recording's script
MIN_WORDS = 12

Opening = str
Entry = dict[str, Any]


def words(text: str) -> list[str]:
    text = re.sub(r"['’]", "", text.lower())
    text = re.sub(r"(?<=[a-z])1|1(?=[a-z])", "i", text)  # the usual OCR slip: "gr1nds"
    return re.sub(r"[^a-z ]+", " ", text).split()


def runs(tokens: list[str]) -> set[tuple[str, ...]]:
    return {tuple(tokens[i : i + 3]) for i in range(len(tokens) - 2)}


NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}


def announced(opening: str) -> tuple[int | None, str | None]:
    """The unit and section the speaker names first, as in "Track 2. Unit 1. Listening. Exercise 5"."""
    start = opening[:120].lower()
    unit = re.search(rf"\bunit (\d{{1,2}}|{'|'.join(NUMBERS)})\b", start)
    if not unit:
        return None, None
    number = NUMBERS.get(unit[1]) or int(unit[1])
    section = re.match(r"\W*(listening|speaking|pronunciation|vocabulary)\b", start[unit.end() :])
    return (number if 1 <= number <= 10 else None), (section[1] if section else None)


def agreement(opening: str, script: str) -> float:
    heard = runs(words(opening))
    return len(heard & runs(words(script))) / len(heard) if heard else 0.0


def first_line(opening: str, script: str) -> int | None:
    """Index of the script line where the heard words begin."""
    heard = runs(words(opening))
    tokens: list[str] = []
    line_of: list[int] = []
    for i, line in enumerate(script.split("\n")):
        found = words(line)
        tokens += found
        line_of += [i] * len(found)
    hits = [i for i in range(len(tokens) - 2) if tuple(tokens[i : i + 3]) in heard]
    # One shared phrase can be chance; the opening is where several runs fall close together.
    for i in hits:
        if sum(i <= j < i + 20 for j in hits) >= 4:
            return line_of[i]
    return None


def plausible_length(script: str, seconds: float) -> bool:
    """A script must fit its recording. More words than anyone can say means a neighbour's text is still attached."""
    rate = len(script.split()) / max(seconds, 1)
    return rate <= 4.2 and (rate >= 0.25 or seconds < 40)


def confirm_scripts(
    scripts: dict[Hashable, Entry], openings: dict[Hashable, Opening], read: frozenset[Hashable] = frozenset()
) -> dict[Hashable, Entry]:
    """Return the scripts of one book with `speech` set to confirmed, moved, unconfirmed or not_checked.

    `read` names recordings whose script was compared with the heard words by reading, because single
    words, syllables or long pauses defeat the automatic comparison.
    """
    out = {k: dict(e) for k, e in scripts.items()}

    def own(k: Hashable) -> bool:
        if k in read:
            return k in scripts
        return k in out and agreement(openings.get(k, ""), out[k]["transcript"]) >= CONFIRMED

    moved: set[Hashable] = set()
    spare = 0
    for _ in range(2 * len(openings)):
        change = None
        for k, heard in openings.items():
            if len(words(heard)) < MIN_WORDS or own(k):
                continue
            others = [(agreement(heard, e["transcript"]), str(j), j) for j, e in out.items() if j != k]
            score, _, host = max(others, default=(0.0, "", None))
            at = first_line(heard, out[host]["transcript"]) if score >= FOUND else None
            if at is not None:
                change = (k, host, at)
                break
        if change is None:
            break
        k, host, at = change
        source = out[host]
        lines = source["transcript"].split("\n")
        start = first_line(openings.get(host, ""), out[host]["transcript"]) if own(host) else None
        if start == at:
            break  # two recordings of the same passage: leave both as they are
        if start is None:
            mine, rest = lines[at:], []
        elif at > start:
            mine, rest = lines[at:], lines[:at]
        else:
            mine, rest = lines[at:start], lines[start:]
        if rest:
            out[host] = {**source, "transcript": "\n".join(rest).strip()}
        else:
            del out[host]
            moved.discard(host)
        if k in out:
            spare += 1  # keep the script that was wrongly here: it belongs to another recording
            out[("spare", spare)] = out.pop(k)
        out[k] = {**source, "transcript": "\n".join(mine).strip(), "exerciseRef": None}
        moved.add(k)
    out = {k: e for k, e in out.items() if k in scripts or k in openings}
    for k, e in out.items():
        if own(k):
            e["speech"] = "moved" if k in moved else "confirmed"
        else:
            comparable = min(len(words(openings.get(k, ""))), len(words(e["transcript"]))) >= MIN_WORDS
            e["speech"] = "unconfirmed" if comparable else "not_checked"
    return out
