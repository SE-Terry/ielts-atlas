"""Tests for Phase 9.5-9.6 Academic Textbook Intelligence and Language Foundations."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from textbook_intelligence.pipeline import (
    classify_recording,
    detect_printed_page,
    infer_question_type,
    parse_complete_scripts,
    parse_mindset_scripts,
)

ACADEMIC_DIR = ROOT / "courses" / "academic"
DERIVED_ROOT = Path("/mnt/data/ielts-atlas/phase9-textbook-intelligence")


def test_academic_grammar_has_30_unique_lessons():
    pkg = json.loads((ACADEMIC_DIR / "academic-grammar.json").read_text())
    assert pkg["id"] == "academic-grammar"
    lessons = [l for u in pkg["units"] for l in u["lessons"]]
    assert len(lessons) == 30
    ids = [l["id"] for l in lessons]
    assert len(set(ids)) == 30
    for lesson in lessons:
        assert len(lesson["activities"]) >= 2
        assert any("answers" in a for a in lesson["activities"])
        assert any(a["kind"] == "reflection" for a in lesson["activities"])


def test_academic_vocabulary_grounded_and_fsrs_safe():
    pkg = json.loads((ACADEMIC_DIR / "academic-vocabulary.json").read_text())
    assert pkg["id"] == "academic-vocabulary"
    lessons = [l for u in pkg["units"] for l in u["lessons"]]
    assert len(lessons) == 12
    words = {a["word"] for l in lessons for a in l["activities"] if "word" in a}
    assert len(words) == 12


def test_pronunciation_pathway_has_20_activities_and_honest_self_review():
    pkg = json.loads((ACADEMIC_DIR / "academic-pronunciation.json").read_text())
    assert pkg["id"] == "academic-pronunciation"
    acts = [a for u in pkg["units"] for l in u["lessons"] for a in l["activities"]]
    assert len(acts) == 20
    assert all(a["skill"] == "pronunciation" for a in acts)
    # Must never expose listening transcript prematurely in public prompt/learn fields
    for a in acts:
        if a["kind"] == "listening":
            assert "Transcript:" not in a["prompt"]
            assert "Transcript:" not in a["learn"]
    # Self-review speaking activities must not have objective answer keys
    speaking_acts = [a for a in acts if a["kind"] in ("speaking", "reflection")]
    assert len(speaking_acts) >= 8
    assert all("answers" not in a for a in speaking_acts)


def test_expanded_v2_courses_preserve_academic_focus_no_gt_letters():
    for name in ("foundation", "developing", "intermediate", "advanced"):
        v1 = json.loads((ROOT / "courses" / f"{name}.json").read_text())
        v2 = json.loads((ACADEMIC_DIR / f"{name}-v2.json").read_text())
        assert v2["id"] == name
        assert v2["version"] == 2
        assert len(v2["units"]) == len(v1["units"]) + 1
        new_unit = json.dumps(v2["units"][-1]).lower()
        assert "general training letter" not in new_unit
        assert "dear sir or madam" not in new_unit


def test_script_parsers_and_audio_classification():
    mindset_pages = {
        178: "Unit 1 RELATIONSHIPS\nLISTENING\n2 sE:§02\nClerk: Can I help you?\n12 55:5 12\nExaminer: Do you like maps?",
    }
    parsed_m = parse_mindset_scripts("mindset-1", mindset_pages, (178, 178))
    assert 2 in parsed_m and 12 in parsed_m
    assert parsed_m[2]["unitNumber"] == 1
    assert parsed_m[2]["provenance"] == "publisher_verified"

    complete_pages = {
        143: "Unit 1\nCOl Track 1\nAnna: I am Canadian.\nCD1 Track 2\nBen: We meet on Fridays.",
    }
    parsed_c = parse_complete_scripts("complete-5", complete_pages, (143, 143))
    assert (1, 1) in parsed_c and (1, 2) in parsed_c
    assert parsed_c[(1, 1)]["unitNumber"] == 1

    assert classify_recording("pronunciation", "syllable stress", 40.0, 1, False) == "pronunciation"
    assert classify_recording("speaking", "Examiner: tell me about your town", 50.0, 1, False) == "speaking_example"
    assert classify_recording("listening", "Section 1 Questions 1-10", 180.0, 1, False) == "listening_exam_prep"
    assert detect_printed_page("Unit 1\n8\n", 9, -1) == 8
    assert infer_question_type("Decide if the statements are TRUE, FALSE or NOT GIVEN.", "reading") == "tfng"


def test_codex_intake_handoff_contract_when_generated():
    handoff_path = DERIVED_ROOT / "handoff" / "academic-exam-candidates.json"
    if not handoff_path.exists():
        return
    data = json.loads(handoff_path.read_text())
    assert data["candidateCount"] >= 5
    for cand in data["candidates"]:
        # Codex contract: AGY submits uncertified candidates; Codex owns final certification!
        assert cand["eligible"] is False
        assert cand["published"] is False
        assert cand["mockReady"] is False
        assert cand["difficulty"] is None
        assert cand["confidence"] is None
        assert cand["evidence"]
