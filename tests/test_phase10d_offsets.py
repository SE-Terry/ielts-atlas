import pytest

from scripts.phase10d_offsets import normalize_exact


def test_exact_offsets():
    passage = (
        "🌱 First line.\n  "
        + "A long enough sentence on café exports to pass the threshold."
    )
    line = passage.splitlines()[1].strip()
    start = passage.index("  ")
    pos = {
        "verificationMethod": "exact_substring_match",
        "paragraphIndex": 0,
        "sentenceIndex": 0,
        "charStart": start,
        "charEnd": start + len(line),
    }
    item = {
        "resourceVersion": "v",
        "canonicalResourceId": "demo",
        "passagePosition": pos,
        "sourceEvidenceRef": {"sectionId": "x", "excerpt": line},
        "correctAnswer": "café",
        "acceptedAlternatives": [],
    }
    delta = normalize_exact(item, passage, "v")
    assert delta["after"] == [start + 2, len(passage)]
    assert normalize_exact(item, passage.replace("  ", ""), "v") is None
    with pytest.raises(ValueError):
        normalize_exact(item, passage, "other")
    with pytest.raises(ValueError):
        normalize_exact(item, passage.replace("café", "corn"), "v")
    pos["charStart"], pos["charEnd"] = delta["after"]
    with pytest.raises(ValueError):
        normalize_exact(item, passage, "v")
