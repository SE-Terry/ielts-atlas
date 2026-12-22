"""Publisher scripts are matched to recordings by what is heard, not only by the OCR track number."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from textbook_intelligence.speech_check import (
    announced,
    confirm_scripts,
    plausible_length,
)

BOAT = "The boat leaves the old harbour at nine every morning\nand passengers should arrive twenty minutes before that"
ZOO = "Our zoo opened a new house for tropical birds last spring\nand visitors can feed the parrots after lunch"
MILL = "This mill produced paper for three newspapers until the river flooded\nand the owners sold the machines abroad"


def heard(text: str) -> str:
    return "Track seven. " + text.replace("\n", " ")


def entry(text: str, unit: int = 1) -> dict:
    return {"transcript": text, "unitNumber": unit, "section": "listening", "scriptPage": 9, "exerciseRef": "4"}


def test_a_matching_script_is_confirmed_and_unchanged():
    out = confirm_scripts({1: entry(BOAT)}, {1: heard(BOAT)})
    assert (out[1]["transcript"], out[1]["speech"], out[1]["exerciseRef"]) == (BOAT, "confirmed", "4")


def test_a_script_given_to_the_wrong_track_goes_back_to_its_recording():
    out = confirm_scripts({9: entry(ZOO, 3)}, {9: heard(BOAT), 19: heard(ZOO)})
    assert set(out) == {19}
    assert (out[19]["transcript"], out[19]["unitNumber"], out[19]["speech"]) == (ZOO, 3, "moved")


def test_merged_scripts_are_cut_where_the_next_recording_starts():
    out = confirm_scripts({1: entry(f"{BOAT}\n{ZOO}\n{MILL}")}, {1: heard(BOAT), 2: heard(ZOO), 3: heard(MILL)})
    assert [out[k]["transcript"] for k in (1, 2, 3)] == [BOAT, ZOO, MILL]


def test_words_found_in_no_script_leave_it_unconfirmed():
    out = confirm_scripts({1: entry(ZOO)}, {1: heard(MILL)})
    assert out[1]["speech"] == "unconfirmed"


def test_too_little_speech_is_reported_as_not_checked():
    out = confirm_scripts({1: entry(ZOO), 2: entry(BOAT)}, {1: "Track one"})
    assert {out[1]["speech"], out[2]["speech"]} == {"not_checked"}


def test_two_recordings_of_one_passage_do_not_loop():
    out = confirm_scripts({1: entry(BOAT)}, {1: heard(BOAT), 2: heard(BOAT)})
    assert out[1]["transcript"] == BOAT
    assert 2 not in out


def test_a_script_displaced_by_the_right_one_is_not_lost():
    """Track 8's page holds two scripts, and track 9 was given track 19's."""
    out = confirm_scripts({8: entry(f"{MILL}\n{BOAT}"), 9: entry(ZOO, 3)}, {8: heard(MILL), 9: heard(BOAT), 19: heard(ZOO)})
    assert {k: e["transcript"] for k, e in out.items()} == {8: MILL, 9: BOAT, 19: ZOO}
    assert out[19]["unitNumber"] == 3


def test_the_unit_named_by_the_speaker_is_read():
    assert announced("Track 16. Unit 8. Speaking. Exercise 4. Is the mill open") == (8, "speaking")
    assert announced("Track two, unit one, listening, exercise five.") == (1, "listening")
    assert announced("Good morning. " + "x " * 80 + "In unit 3 there was") == (None, None)
    assert announced("Unit 44 is empty") == (None, None)


def test_a_script_must_fit_the_length_of_its_recording():
    assert plausible_length("word " * 300, 120)
    assert not plausible_length("word " * 500, 55)  # a neighbour's script is still attached
    assert not plausible_length("word " * 14, 104)  # most of it is missing
    assert plausible_length("word " * 8, 26)  # a pronunciation list


def test_a_script_compared_by_reading_stays_with_its_recording():
    out = confirm_scripts({1: entry("1 Wind/mill 2 Har/bour")}, {1: heard(MILL)}, frozenset({1}))
    assert out[1]["speech"] == "confirmed"


def test_ocr_ones_inside_words_do_not_hide_a_match():
    out = confirm_scripts({1: entry("The m1ller gr1nds h1s barley 1n winter and sells flour 1n spr1ng")}, {1: "Track 8. The miller grinds his barley in winter and sells flour in spring to everyone."})
    assert out[1]["speech"] == "confirmed"
