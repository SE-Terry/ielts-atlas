"""Verified interactive textbook exercises.

The questions, options and accepted answers come from commercial textbooks, so they are private data,
not source code: `curated/textbook-exercises.json` under TEXTBOOK_INTEL_ROOT. This module only turns
that file into importable records. Answers are stored on the server and never sent before submission.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

SCHEMA = "atlas-curated-exercises-v1"


def _ex(
    *,
    ex_id: str,
    vol: dict[str, Any],
    unit_key: str,
    section: str,
    exercise_number: str,
    title: str,
    page_start: int,
    page_end: int,
    skill: str,
    academic_relevance: str,
    question_type: str,
    instructions: str,
    content: dict[str, Any],
    answer_spec: dict[str, Any],
    audio_refs: list[dict[str, Any]] | None = None,
    learning_objective: str,
    topic: str,
    estimated_minutes: int = 8,
    prerequisites: list[str] | None = None,
    interactive_mode: str = "objective",
    cefr_level: str | None = None,
    representative: bool = False,
) -> dict[str, Any]:
    offset = vol["printedOffset"]
    printed = [max(1, p + offset) for p in range(page_start, page_end + 1)]
    audio_list = audio_refs or []
    transcript_refs = [
        {
            "audioAsset": a["asset"],
            "provenance": a.get("transcriptProvenance", "none"),
            "available": bool(a.get("transcript")),
        }
        for a in audio_list
    ]
    return {
        "id": ex_id,
        "bookId": vol["bookId"],
        "asset": vol["asset"],
        "edition": vol["edition"],
        "unitKey": unit_key,
        "section": section,
        "exerciseNumber": exercise_number,
        "title": title,
        "pageStart": page_start,
        "pageEnd": page_end,
        "printedPages": printed,
        "skill": skill,
        "academicRelevance": academic_relevance,
        "questionType": question_type,
        "instructions": instructions,
        "content": content,
        "answerSpec": answer_spec,
        "audioRefs": audio_list,
        "transcriptRefs": transcript_refs,
        "learningObjective": learning_objective,
        "topic": topic,
        "cefrLevel": cefr_level or vol["cefr"],
        "estimatedMinutes": estimated_minutes,
        "prerequisites": prerequisites or [],
        "eligibility": "eligible",
        "extractionConfidence": 0.98,
        "validationState": "interactive",
        "interactiveMode": interactive_mode,
        "published": True,
        "metadata": {
            "representativeMilestone": representative,
            "isbn": vol["isbn"],
            "documentCategory": vol["category"],
            "sourceProvenance": "publisher_verified_textbook_key",
        },
    }


def get_verified_exercise_specs(
    curated: Path,
    sb_by_book: dict[str, dict[str, Any]],
    wb_by_book: dict[str, dict[str, Any]],
    audio_ref: Callable[[str, str], list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    """Resolve each curated exercise against its volume and its verified recordings."""
    doc = json.loads(curated.read_text(encoding="utf-8"))
    if doc.get("schema") != SCHEMA:
        raise ValueError(f"Unexpected curated exercise file: {curated}")
    volumes = {"sb": sb_by_book, "wb": wb_by_book}
    items: list[dict[str, Any]] = []
    for spec in doc["exercises"]:
        kind, book = spec["vol"]
        audio = [ref for a in spec["audio_refs"] for ref in audio_ref(*a["track"])]
        items.append(_ex(**{**spec, "vol": volumes[kind][book], "audio_refs": audio}))
    if len({i["id"] for i in items}) != len(items):
        raise ValueError("Duplicate curated exercise id")
    return items
