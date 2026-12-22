"""Practice manifests must fail closed before a private development import."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/knowledge"))
from publish import check


def paper():
    return {
        "id": "example",
        "eligible": True,
        "review": "synthetic",
        "area": "Academic Reading",
        "pages": [1, 4, 7, 10],
        "ends": [13, 26, 40],
        "keys": ["A"] * 40,
        "groups": "13:mc,26:mc,40:mc",
        "source": "example",
        "keyPage": 10,
    }


def test_numbers_preserve_passages():
    assert [g[:2] for g in check(paper(), 10)] == [(1, 13), (14, 26), (27, 40)]


@pytest.mark.parametrize(
    "override",
    [
        {"eligible": False},
        {"review": ""},
        {"pages": [1, 5, 4, 10]},
        {"keyPage": 9},
        {"keys": ["A"] * 39 + [" "]},
        {"groups": "14:mc,26:mc,40:mc"},
        {"groups": "13:mc,26:mc,39:mc"},
        {"area": "Listening"},
        {"id": "../example"},
        {"audio": "wrong"},
    ],
)
def test_unsafe_manifests(override):
    with pytest.raises(ValueError):
        check(paper() | override, 10)


def test_native_listening_part_preserves_numbering():
    r = dict(
        paper(),
        id="family-c19-t1-p3",
        source="cambridge-19",
        area="Listening",
        audio="fixture",
        script=[5, 6],
        scriptText="sample " * 300,
        part=3,
        pages=[1, 3],
        ends=[30],
        keys=["B"] * 10,
        groups="24:mc,30:features",
    )
    assert [g[:2] for g in check(r, 10)] == [(21, 24), (25, 30)]
    for bad in [
        {"part": 1},
        {"ends": [40]},
        {"scriptText": ""},
        {"keys": ["A"] * 9},
        {"eligible": False},
        {"groups": "29:mc"},
    ]:
        with pytest.raises(ValueError):
            check(r | bad, 10)


def test_illustrated_tasks():
    import io

    from PIL import Image
    from visuals import TASKS, render

    images = {render(key) for key in TASKS}
    assert len(images) == len(TASKS)
    for data in images:
        im = Image.open(io.BytesIO(data))
        assert im.size == (1440, 880)
        im.verify()


def test_review_invalidated_by_answer_swap():
    import hashlib
    import json

    from publish import checked_academic

    row = {"id": "synthetic", "keys": ["A", "B"], "pages": [3, 6]}
    proof = {
        "synthetic": hashlib.sha256(
            json.dumps(row, sort_keys=True).encode()
        ).hexdigest()
    }
    assert checked_academic([row], proof) == [row]
    for patch in [{"keys": ["B", "A"]}, {"pages": [3, 7]}, {"audio": "different"}]:
        with pytest.raises(ValueError):
            checked_academic([row | patch], proof)
