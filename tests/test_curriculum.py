"""Independent editorial expectations for the private Atlas v1 packages."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKAGES = {
    p.stem: json.loads(p.read_text()) for p in (ROOT / "courses").glob("*.json")
}
UNITS = [u for c in PACKAGES.values() for u in c["units"]]
ITEMS = [a for u in UNITS for lesson in u["lessons"] for a in lesson["activities"]]

# Literal responses, independent of the order of displayed options.
EXPECTED = {
    "library-notice": ["passport"],
    "library-audio": ["nine", "9", "9:00", "9 am", "9am", "09:00", "nine am"],
    "library-verb": ["borrows"],
    "library-loan": ["borrow"],
    "library-transfer": ["Not Given"],
    "market-events": [
        "Open in the school yard",
        "Storm damage",
        "Test the station hall",
        "Move to the theatre",
    ],
    "market-audio": ["garage"],
    "market-past": ["chose"],
    "market-permanent": ["permanently"],
    "market-evidence": ["Attendance rose by 20.", "Stall rent remained stable."],
    "education-purpose": ["To reveal missing information"],
    "education-view": ["Yes"],
    "education-audio": ["claim"],
    "education-contrast": ["Although"],
    "education-pairs": ["a conclusion", "an experiment", "a draft"],
    "education-claim": ["Members had higher marks."],
    "technology-summary": ["entrance"],
    "technology-evidence": ["Not Given"],
    "technology-audio": ["Larger buttons", "Language menu"],
    "technology-passive": ["is issued"],
    "technology-term": ["usability"],
    "technology-error": ["process"],
    "cities-route": ["It would reduce a difference in surface quality."],
    "cities-count": ["False"],
    "cities-audio": ["fountain"],
    "cities-future": ["plants"],
    "cities-access": ["access"],
    "cities-conditions": [
        "If the path opens, we will visit.",
        "We will ride if the bus arrives.",
    ],
    "archives-interpret": ["No"],
    "archives-audio": ["Some tenants may have feared signing."],
    "archives-modal": ["might have discarded"],
    "archives-bias": ["under-represented"],
    "archives-sample": ["Poll respondents back evening lectures"],
}


def test_editorial_keys():
    actual = {}
    for a in ITEMS:
        if a["kind"] in {"writing", "speaking", "reflection"}:
            assert "answers" not in a
            continue
        key = a["answers"]
        assert len(set(key)) == len(key)
        if "options" in a:
            assert set(key) <= set(a["options"])
        actual[a["id"]] = key
    assert actual == EXPECTED


def test_progression_and_coverage():
    previous = []
    assert len(PACKAGES) == 4
    for name in ("foundation", "developing", "intermediate", "advanced"):
        course = PACKAGES[name]
        assert course["id"] == name and course["prerequisites"] == previous
        previous = [name]
    assert [u["id"] for u in PACKAGES["intermediate"]["units"]] == [
        "education",
        "technology",
        "cities",
    ]
    ids = set()
    for u in UNITS:
        items = [a for lesson in u["lessons"] for a in lesson["activities"]]
        for node in [u, *u["lessons"], *items]:
            assert node["id"] not in ids
            ids.add(node["id"])
        assert {a["skill"] for a in items if a["kind"] != "reflection"} == {
            "reading",
            "listening",
            "writing",
            "speaking",
            "grammar",
            "vocabulary",
        }
        assert u["lessons"][-1]["title"].startswith("Checkpoint")
        assert items[-1]["kind"] == "reflection" and "answers" in items[-2]
        for a in items:
            assert all(
                a[k].strip()
                for k in ("prompt", "learn", "example", "hint", "explanation")
            )


def test_recording_inputs():
    module = runpy.run_path(str(ROOT / "scripts" / "workbook-media.py"))
    tracks = {name: script for name, script, _ in module["tracks"]()}
    assert set(tracks) == {u["id"] + ".mp3" for u in UNITS}
    for a in ITEMS:
        public = json.dumps(
            {k: v for k, v in a.items() if k not in ("answers", "explanation")},
            ensure_ascii=False,
        )
        assert "Transcript:" not in public
        if a["skill"] == "listening":
            script = tracks[a["audio"]]
            assert script not in public and len(script.split()) >= 30
            if "options" not in a:
                assert EXPECTED[a["id"]][0] in script.lower()
        else:
            assert "audio" not in a
