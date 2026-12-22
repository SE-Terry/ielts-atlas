"""Phase 10C.1 Python VisualV2 contract parity, manifest fingerprint, and package verification tests."""

from __future__ import annotations

import copy
import json
import math
import sys
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.phase10c1.contracts import (
    PACKAGE_VERSION,
    VISUAL_RECOVERY_SCHEMA_VERSION,
    VisualRecoveryManifestV2,
    VisualV2,
    canonical_json_bytes,
    compute_package_fingerprint,
    parse_json_strict,
)

SHARED_FIXTURES_PATH = REPO_ROOT / "tests/fixtures/visual_v2_shared_fixtures.json"
PRIVATE_PACKAGE_ROOT = Path("/mnt/data/ielts-atlas/phase10c1/package")


def _load_shared() -> dict[str, Any]:
    return json.loads(SHARED_FIXTURES_PATH.read_text(encoding="utf-8"))


def _apply_mutation(record: dict[str, Any], mutation: str) -> dict[str, Any]:
    x = copy.deepcopy(record)
    if mutation == "panel_1_wrong_unit":
        x["data"]["panels"][1]["series"][0]["unit"] = "kWh per person"
    elif mutation == "panel_0_unknown_axis":
        x["data"]["panels"][0]["series"][0]["axis"] = "unknown"
    elif mutation == "duplicate_point":
        x["data"]["panels"][0]["series"][0]["points"][0]["period"] = "2020"
    elif mutation == "drop_second_panel":
        x["data"]["panels"].pop()
    elif mutation == "string_point_value":
        x["data"]["panels"][0]["series"][0]["points"][0]["value"] = "0"
    elif mutation == "omit_point_value":
        del x["data"]["panels"][0]["series"][0]["points"][0]["value"]
    elif mutation == "illustrative_add_indicator":
        x["source"]["indicators"] = ["FAKE.IND"]
    elif mutation == "empirical_map":
        x["source"]["dataset"] = "world_bank_wdi"
        x["source"]["classification"] = "empirical"
        x["source"]["indicators"] = ["FAKE.IND"]
    else:
        raise AssertionError(f"Unknown mutation: {mutation}")
    return x


def test_shared_positive_fixtures_validate_and_round_trip() -> None:
    shared = _load_shared()
    for item in shared["positive"]:
        rec = VisualV2.model_validate(item["record"])
        raw = canonical_json_bytes(rec.model_dump(mode="python"))
        assert not raw.startswith(b"\xef\xbb\xbf")
        reparsed = parse_json_strict(raw)
        assert reparsed == item["record"], item["name"]
        VisualV2.model_validate(reparsed)


def test_shared_negative_fixtures_rejected() -> None:
    shared = _load_shared()
    positives = {item["name"]: item["record"] for item in shared["positive"]}
    for item in shared["negative"]:
        candidate = copy.deepcopy(positives[item["base"]])
        if "patch" in item:
            candidate.update(copy.deepcopy(item["patch"]))
        if "mutation" in item:
            candidate = _apply_mutation(candidate, item["mutation"])
        with pytest.raises(ValidationError, match="."):
            VisualV2.model_validate(candidate)


def test_non_finite_and_bool_numbers_rejected() -> None:
    shared = _load_shared()
    base = shared["positive"][0]["record"]
    for bad in (math.nan, math.inf, -math.inf, True, False):
        x = copy.deepcopy(base)
        x["data"]["panels"][0]["series"][0]["points"][0]["value"] = bad
        with pytest.raises(ValidationError):
            VisualV2.model_validate(x)


def test_eg_cft_accs_zs_alias_quarantined() -> None:
    shared = _load_shared()
    q = copy.deepcopy(shared["positive"][1]["record"])
    q["source"]["indicators"] = ["eg.cft.accs.zs"]
    q["data"]["panels"][0]["series"][0]["indicator"] = "eg.cft.accs.zs"
    q["policy"]["processing"] = "local"
    with pytest.raises(ValidationError, match="Pending source review"):
        VisualV2.model_validate(q)


def test_strict_json_parser_rejects_bom_duplicate_keys_and_nan() -> None:
    with pytest.raises(ValueError, match="BOM"):
        parse_json_strict(b"\xef\xbb\xbf{}")
    with pytest.raises(ValueError, match="Duplicate"):
        parse_json_strict(b'{"a": 1, "a": 2}')
    with pytest.raises(ValueError, match="Non-finite"):
        parse_json_strict(b'{"a": NaN}')


def test_manifest_fingerprint_formula_deterministic_and_tamper_evident() -> None:
    inputs = [
        {"name": "b.json", "bytes": 20, "sha256": "b" * 64},
        {"name": "a.json", "bytes": 10, "sha256": "a" * 64},
    ]
    files = [
        {"name": "validation.json", "bytes": 300, "sha256": "e" * 64},
        {"name": "records.json", "bytes": 200, "sha256": "d" * 64},
        {"name": "provenance.json", "bytes": 100, "sha256": "c" * 64},
    ]
    fp1 = compute_package_fingerprint(
        schema_version=VISUAL_RECOVERY_SCHEMA_VERSION,
        package_version=PACKAGE_VERSION,
        catalogue_version="1" * 64,
        parent_package_fingerprint="2" * 64,
        generator_commit="abc1234",
        inputs=inputs,
        files=files,
    )
    fp2 = compute_package_fingerprint(
        schema_version=VISUAL_RECOVERY_SCHEMA_VERSION,
        package_version=PACKAGE_VERSION,
        catalogue_version="1" * 64,
        parent_package_fingerprint="2" * 64,
        generator_commit="abc1234",
        inputs=list(reversed(inputs)),
        files=list(reversed(files)),
    )
    assert fp1 == fp2

    manifest = VisualRecoveryManifestV2.model_validate(
        {
            "schemaVersion": VISUAL_RECOVERY_SCHEMA_VERSION,
            "packageVersion": PACKAGE_VERSION,
            "catalogueVersion": "1" * 64,
            "parentPackageFingerprint": "2" * 64,
            "generatorCommit": "abc1234",
            "builtAtUtc": "2026-12-22T00:00:00Z",
            "counts": {"totalRecovered": 1014},
            "inputs": sorted(inputs, key=lambda x: x["name"]),
            "files": sorted(files, key=lambda x: x["name"]),
            "packageFingerprint": fp1,
            "publicationCommand": "node --import tsx scripts/phase10c1-publish.ts",
            "rollbackCommand": "psql \"$DATABASE_URL\" -c \"delete from ai_visual_evidence where (metadata->>'v')='2';\"",
        }
    )
    assert manifest.packageFingerprint == fp1

    tampered = manifest.model_dump(mode="python")
    tampered["packageFingerprint"] = "f" * 64
    with pytest.raises(ValidationError, match="packageFingerprint mismatch"):
        VisualRecoveryManifestV2.model_validate(tampered)


@pytest.mark.skipif(
    not (PRIVATE_PACKAGE_ROOT / "manifest.json").exists(),
    reason="Private Phase 10C.1 package not present in this environment",
)
def test_private_package_on_disk_passes_strict_validation() -> None:
    manifest = VisualRecoveryManifestV2.model_validate(
        parse_json_strict((PRIVATE_PACKAGE_ROOT / "manifest.json").read_bytes())
    )
    assert manifest.counts["totalRecovered"] == 1014
    assert manifest.counts["bySource"] == {
        "atlas_illustrative": 52,
        "gapminder": 48,
        "world_bank_wdi": 914,
    }
    assert manifest.counts["dualUnitMixed"] == 80
    assert manifest.counts["quarantinedEgCftAccsZs"] == 9
    assert manifest.counts["byPolicy"] == {"staged": 1014}

    records = parse_json_strict((PRIVATE_PACKAGE_ROOT / "records.json").read_bytes())
    assert len(records) == 1014
    assert [r["promptId"] for r in records] == sorted(r["promptId"] for r in records)
    for rec in records:
        parsed = VisualV2.model_validate(rec)
        assert parsed.policy.processing == "staged"
        assert parsed.policy.localOnly is True
        assert parsed.policy.cloudImage is False
        assert parsed.policy.cloudStructured is False
