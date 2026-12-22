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
