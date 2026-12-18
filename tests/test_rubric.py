"""Rubric extraction: paragraph assembly from positioned fragments, and (when the licensed PDFs
are present on this host) a full extraction that must pass every validation check."""

import os
from pathlib import Path

import pytest

from ielts_kb.rubric import Fragment, module_of, paragraphs, validate


def frag(top, left, text, bold=False, width=200):
    return Fragment(top, left, width, 18, 14, "#000000", [(text, bold)])


def test_lines_join_into_paragraphs_by_spacing():
    paras = paragraphs(
        [
            frag(
                176,
                83,
                "A clear and fully developed position is presented which directly ",
            ),
            frag(194, 83, "answers the question/s."),
            frag(229, 83, "Ideas are relevant."),
        ]
    )
    assert ["".join(t for t, _ in p) for p in paras] == [
        "A clear and fully developed position is presented which directly answers the question/s.",
        "Ideas are relevant.",
    ]


def test_bold_run_after_regular_text_on_one_line_keeps_a_space_and_its_weight():
    paras = paragraphs(
        [
            frag(100, 83, "The purpose may be confused.", width=180),
            frag(100, 270, "The tone may be inappropriate.", bold=True),
        ]
    )
    assert paras == [
        [
            ("The purpose may be confused. ", False),
            ("The tone may be inappropriate.", True),
        ]
    ]


def test_hyphenated_line_break_is_not_split_by_a_space():
    paras = paragraphs(
        [
            frag(100, 83, "Some hesitation, repetition and/or self-"),
            frag(118, 83, "correction may occur."),
        ]
    )
    assert (
        "".join(t for t, _ in paras[0])
        == "Some hesitation, repetition and/or self-correction may occur."
    )


def test_reading_order_is_by_line_then_left_edge():
    paras = paragraphs(
        [
            frag(118, 83, "second line"),
            frag(100, 300, "end of first", width=90),
            frag(100, 83, "start of first", width=150),
        ]
    )
    assert "".join(t for t, _ in paras[0]) == "start of first end of first second line"


def test_module_labels_come_only_from_the_official_prefix():
    assert module_of("(Academic) Key features are selected.") == "academic"
    assert (
        module_of("(General Training) All bullet points are presented.")
        == "general_training"
    )
    assert module_of("The response covers the requirements of the task.") is None


def test_validation_flags_missing_bands_and_task_contamination():
    def rec(task, criterion, band, text):
        return {
            "task": task,
            "criterion": criterion,
            "band": band,
            "spansAllCriteria": False,
            "page": 7,
            "bbox": [0, 0, 1, 1],
            "paragraphs": [{"text": text, "bold": [], "module": None}],
        }

    crits = [
        "task_response",
        "coherence_cohesion",
        "lexical_resource",
        "grammatical_range_accuracy",
    ]
    d = [
        rec("task2", c, b, "Ideas are relevant.") for c in crits for b in range(1, 10)
    ]  # band 0 missing
    d[0]["paragraphs"][0]["text"] = (
        "(Academic) Key features are selected."  # Task 1 wording in Task 2
    )
    report = validate(
        {
            "extractor": "t",
            "tool": "t",
            "rubrics": [
                {
                    "rubric": "r",
                    "skill": "writing",
                    "version": "v",
                    "document": "d",
                    "sourceSha256": "s",
                    "assetPath": "a",
                    "pages": [
                        {
                            "page": 7,
                            "title": "Writing Task 2 Band Descriptors",
                            "rows": [],
                            "columns": crits,
                            "unassigned": [],
                        }
                    ],
                    "descriptors": d,
                }
            ],
        }
    )
    failed = {c["check"] for c in report["checks"] if not c["ok"]}
    assert not report["passed"]
    assert any("bands 0-9 present" in c for c in failed)
    assert any("no Task 1 wording in Task 2" in c for c in failed)
    assert any("module-specific" in c for c in failed)


ASSETS = os.environ.get("ASSET_ROOT")


@pytest.mark.skipif(
    not ASSETS or not Path(ASSETS).is_dir(),
    reason="licensed descriptor PDFs are not in the repository",
)
def test_real_descriptor_pdfs_extract_and_validate():
    from ielts_kb.rubric import crosscheck, extract

    result = extract(Path(ASSETS))
    report = validate(result, crosscheck(result, Path(ASSETS)), Path(ASSETS))
    assert report["passed"], [c for c in report["checks"] if not c["ok"]]
    assert [r["descriptors"] for r in report["rubrics"]] == [80, 40]
