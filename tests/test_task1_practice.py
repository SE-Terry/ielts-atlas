import json

import pytest

from ielts_kb.normalization import catalog


def test_original_visual_requires_review_and_keeps_data_separate():
    item = {
        "source": "atlas-practice",
        "sha256": "abc",
        "origin": "chart.png",
        "key": "chart.png",
        "mime": "image/png",
    }
    info = {
        "approved": True,
        "description": "Compare transport modes.",
        "visual_type": "pie",
        "data": {"rail": 60, "bus": 40},
    }
    out = {"prompts": []}
    for invalid in [
        {},
        dict(info, approved=False),
        dict(info, data=None),
        dict(info, visual_type="unknown"),
        dict(info, description=" "),
    ]:
        with pytest.raises(ValueError):
            catalog.original_practice(out, item, {"abc": invalid})
    document = catalog.original_practice(out, item, {"abc": info})
    (prompt,) = out["prompts"]
    assert prompt["ready"] and prompt["asset"] == "abc"
    assert prompt["category"] == "original_practice"
    assert "Atlas original practice" in prompt["text"] and "150 words" in prompt["text"]
    assert "rail" in document["pages"][0] and "rail" not in prompt["text"]


def test_reviewed_description_respects_exclusions(tmp_path, monkeypatch):
    monkeypatch.setattr(catalog, "ROOT", tmp_path)
    folder = tmp_path / "legacy-msg"
    folder.mkdir()
    review = {
        "has_prompt": True,
        "visual_type": "bar",
        "description": "Compare the cities.",
    }
    (folder / "review.json").write_text(
        json.dumps({"a": review, "b": dict(review, excluded_reason="Repeated visual")})
    )
    out = {"prompts": []}
    docs = {
        ("legacy-msg", "Writing Task 1/" + k): {
            "source": "legacy-msg",
            "origin": k,
            "sha256": k,
        }
        for k in "ab"
    }
    catalog.legacy(out, docs, {"a": ["ocr"], "b": ["ocr"]})
    assert [p["ready"] for p in out["prompts"]] == [True, False]
    assert "Compare the cities." in out["prompts"][0]["text"]
