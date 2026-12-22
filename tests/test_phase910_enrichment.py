"""Phase 9.10: original Task 1 visuals, Cambridge 19 Listening papers and the private calibration inventory."""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/knowledge"))

import calibration_inventory
import publish_academic
import visuals_academic
import visuals_academic_phase910


def test_phase910_visuals_are_distinct_and_labelled_as_atlas_originals():
    overlap = set(visuals_academic.EXTRA_TASKS) & set(visuals_academic_phase910.PHASE910_TASKS)
    assert not overlap
    counts = {"map": 0, "process": 0}
    hashes = set()
    for slug, spec in visuals_academic_phase910.PHASE910_TASKS.items():
        assert spec["kind"] in counts
        raw = spec["render"]()
        assert raw[:8] == b"\x89PNG\r\n\x1a\n", f"{slug} is not a valid PNG"
        assert len(raw) > 10_000
        h = hashlib.sha256(raw).hexdigest()
        assert h not in hashes, f"Duplicate visual rendered for {slug}"
        hashes.add(h)
        counts[spec["kind"]] += 1
    assert counts == {"map": 9, "process": 13}


def test_link_cam19_complete_listening_papers_preserves_part_ids():
    tables: dict[str, list] = {"identities": [], "papers": [], "sections": []}
    for t in range(1, 5):
        for p in range(1, 5):
            tables["sections"].append(
                (
                    f"family-c19-t{t}-p{p}",
                    "cambridge-19",
                    "5c90" + "0" * 60,
                    p * 2,
                    p * 2 + 1,
                    None,
                    "Listening",
                    None,
                    "transcript",
                    "a" * 64,
                    "5c90" + "0" * 60,
                    "1\n2",
                )
            )
    linked = publish_academic.link_cam19_complete_listening_papers(tables)
    assert linked == ["family-c19-l1", "family-c19-l2", "family-c19-l3", "family-c19-l4"]
    assert len(tables["papers"]) == 4
    assert all(row[5] == f"family-c19-l{i // 4 + 1}" for i, row in enumerate(tables["sections"]))
    assert [row[0] for row in tables["sections"]][:4] == [
        "family-c19-t1-p1",
        "family-c19-t1-p2",
        "family-c19-t1-p3",
        "family-c19-t1-p4",
    ]


def test_linked_cam19_papers_are_not_offered_as_verified_for_strict_exams():
    assert publish_academic.VERIFIED_COMPLETE_LISTENING == ["family-l1", "family-l2", "family-l3", "family-l4"]
    source = (ROOT / "scripts/knowledge/publish_academic.py").read_text()
    assert '"assembly": [],' in source


ESSAY = " ".join(["word"] * 120)
COMMENT = " ".join(["remark"] * 25)


def test_calibration_samples_separate_essay_and_comment_and_stay_held_out():
    text = (
        f"TEST 2, WRITING TASK 1\nThis is an answer written by a candidate who achieved a Band 6.5 score.\n{ESSAY}\n"
        f"Here is the examiner's comment:\n{COMMENT}\n128\nSample Writing answers\n"
    )
    [found] = calibration_inventory.samples(19, text, "ocr")
    assert (found["id"], found["overallBand"], found["criterionScores"]) == ("cam19-ac-t2-w1", 6.5, None)
    assert found["essay"] == ESSAY
    assert found["examinerComment"] == COMMENT
    assert (found["use"], found["localOnly"], found["essayManuallyVerified"]) == ("held_out", True, False)


def test_calibration_book_three_prints_the_comment_first_and_skips_general_training():
    head = "WRITING TASK 1\n{gt}This answer achieved a Band 5 score. Here is the examiner's comment:\n"
    academic = "TEST 1, " + head.format(gt="") + f"{COMMENT}\n\n{ESSAY}\n"
    general = "TEST A, " + head.format(gt="GENERAL TRAINING\n") + f"{COMMENT}\n\n{ESSAY}\n"
    [found] = calibration_inventory.samples(3, academic + general, "typeset_text")
    assert found["essay"] == ESSAY
    assert found["examinerComment"] == COMMENT


def test_calibration_refuses_an_incomplete_sample():
    text = f"TEST 1, WRITING TASK 2 Band 6 score\ntoo short\nHere is the examiner's comment:\n{COMMENT}"
    with pytest.raises(ValueError, match="Incomplete"):
        calibration_inventory.samples(21, text, "embedded_ocr_layer")


def test_publisher_names_files_that_are_missing_or_changed_whatever_the_folder_is_called(tmp_path):
    root = tmp_path / "attachments"
    (root / "ab").mkdir(parents=True)
    good, changed = b"invented image", b"another image"
    digest = hashlib.sha256(good).hexdigest()
    (root / "ab/good.png").write_bytes(good)
    (root / "ab/changed.png").write_bytes(changed)
    tables = {
        "assets": [
            (digest, "ab/good.png", len(good), "image/png", None, "file", []),
            (digest, "ab/changed.png", len(good), "image/png", None, "file", []),
            (digest, "ab/absent.png", len(good), "image/png", None, "file", []),
        ]
    }
    assert publish_academic.missing_files(root, tables) == ["ab/changed.png", "ab/absent.png"]
