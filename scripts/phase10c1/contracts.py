"""Pydantic v2 strict mirror of Codex's packages/contracts/visual-v2.ts.

Enforces identical validation rules to the Zod VisualV2 contract:
- Extra fields and type coercion forbidden (ConfigDict(extra="forbid", strict=True))
- Finite JSON numbers (int or float, never bool, NaN, or Infinity)
- Required nullable fields (never omitted)
- Exact superRefine invariants (empirical/illustrative consistency, policy/cloud
  exclusivity, EG.CFT.ACCS.ZS quarantine, panel/axis/unit/series/point checks)
- Exact Codex packageFingerprint formula for visual-recovery.v2 manifests
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    model_validator,
)
from pydantic_core import PydanticCustomError

VISUAL_RECOVERY_SCHEMA_VERSION = "visual-recovery.v2"
PACKAGE_VERSION = "phase10c1-visual-evidence-v1"
QUARANTINED_INDICATORS = frozenset({"EG.CFT.ACCS.ZS"})

_DIGEST_RE = re.compile(r"^[0-9a-f]{64}$")
_ALL_ZERO_RE = re.compile(r"^0+$")


def _validate_label(v: Any) -> str:
    if not isinstance(v, str):
        raise PydanticCustomError("label_type", "Label must be a string")
    if len(v) < 1 or len(v) > 180:
        raise ValueError("Label length must be between 1 and 180")
    if v.strip() != v:
        raise ValueError("Label must not have leading or trailing whitespace")
    return v


def _validate_digest(v: Any) -> str:
    if not isinstance(v, str):
        raise PydanticCustomError("digest_type", "Digest must be a string")
    if not _DIGEST_RE.fullmatch(v) or _ALL_ZERO_RE.fullmatch(v):
        raise ValueError("Digest must be a non-zero 64-character lowercase hex SHA-256")
    return v


def _validate_unique_labels(v: Any) -> list[str]:
    if not isinstance(v, list):
        raise PydanticCustomError("labels_type", "Labels must be a list")
    if len(v) > 100:
        raise ValueError("Labels array must have at most 100 items")
    out = [_validate_label(item) for item in v]
    if len(set(out)) != len(out):
        raise ValueError("Labels array must contain unique items")
    return out


def _validate_finite_number(v: Any) -> int | float:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise PydanticCustomError(
            "number_type",
            "Value must be a JSON number (int or float, not bool or string)",
        )
    if not math.isfinite(v):
        raise ValueError("Value must be finite (no NaN or Infinity)")
    return v


def _validate_nullable_finite_number(v: Any) -> int | float | None:
    if v is None:
        return None
    return _validate_finite_number(v)


def _validate_nonempty_trimmed(v: Any) -> str:
    if not isinstance(v, str):
        raise PydanticCustomError("string_type", "Field must be a string")
    if len(v.strip()) < 1:
        raise ValueError("Field must not be blank")
    if v.strip() != v:
        raise ValueError("Field must not have leading or trailing whitespace")
    return v


def _validate_nonempty_str(v: Any) -> str:
    if not isinstance(v, str) or len(v) < 1:
        raise PydanticCustomError("string_type", "Field must be a non-empty string")
    return v


def _validate_map_triple(v: Any) -> list[str]:
    if not isinstance(v, (list, tuple)) or len(v) != 3:
        raise PydanticCustomError(
            "map_triple", "Relationship must be a 3-element array of labels"
        )
    return [_validate_label(item) for item in v]


LabelStr = Annotated[str, BeforeValidator(_validate_label)]
DigestStr = Annotated[str, BeforeValidator(_validate_digest)]
UniqueLabels = Annotated[list[LabelStr], BeforeValidator(_validate_unique_labels)]
NullableFiniteNumber = Annotated[
    int | float | None, BeforeValidator(_validate_nullable_finite_number)
]
NonEmptyTrimmedStr = Annotated[str, BeforeValidator(_validate_nonempty_trimmed)]
NonEmptyStr = Annotated[str, BeforeValidator(_validate_nonempty_str)]
MapRelationshipTriple = Annotated[list[str], BeforeValidator(_validate_map_triple)]


def _validate_unique_str_list(v: list[str]) -> list[str]:
    if len(set(v)) != len(v):
        raise ValueError("List items must be unique")
    return v


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class VisualV2Axis(StrictModel):
    id: LabelStr
    unit: LabelStr
    scale: LabelStr


class VisualV2Point(StrictModel):
    category: LabelStr | None
    period: LabelStr | None
    value: NullableFiniteNumber


class VisualV2Series(StrictModel):
    label: LabelStr
    indicator: LabelStr | None
    axis: LabelStr
    unit: LabelStr
    points: list[VisualV2Point] = Field(min_length=1, max_length=150)


class VisualV2Panel(StrictModel):
    id: LabelStr
    kind: Literal["bar", "table", "line", "pie"]
    axes: list[VisualV2Axis] = Field(min_length=1, max_length=8)
    series: list[VisualV2Series] = Field(min_length=1, max_length=80)


class VisualV2ChartData(StrictModel):
    kind: Literal["line", "bar", "pie", "table", "mixed"]
    categories: UniqueLabels
    periods: UniqueLabels
    panels: list[VisualV2Panel] = Field(min_length=1, max_length=10)


class VisualV2MapData(StrictModel):
    kind: Literal["map"] = "map"
    periods: UniqueLabels
    relationships: list[MapRelationshipTriple] = Field(min_length=1, max_length=100)


class VisualV2ProcessData(StrictModel):
    kind: Literal["process"] = "process"
    stages: list[LabelStr] = Field(min_length=2, max_length=80)
    direction: LabelStr


VisualV2Data = Annotated[
    VisualV2ChartData | VisualV2MapData | VisualV2ProcessData,
    Field(discriminator="kind"),
]


class VisualV2Source(StrictModel):
    dataset: Literal["world_bank_wdi", "gapminder", "atlas_illustrative"]
    version: LabelStr
    inputSha256: DigestStr
    key: LabelStr
    indicators: UniqueLabels
    classification: Literal["empirical", "authored_illustrative"]
    attribution: NonEmptyTrimmedStr
    notices: list[NonEmptyStr]
    transformations: list[NonEmptyTrimmedStr] = Field(min_length=1)


class VisualV2Policy(StrictModel):
    processing: Literal["staged", "local", "approved"]
    cloudImage: bool
    cloudStructured: bool
    localOnly: bool


class VisualV2(StrictModel):
    v: Literal[2] = 2
    origin: Literal["atlas-practice"] = "atlas-practice"
    promptId: LabelStr
    canonicalId: LabelStr
    version: DigestStr
    sha256: DigestStr
    verifiedBy: LabelStr
    source: VisualV2Source
    policy: VisualV2Policy
    data: VisualV2Data

    @model_validator(mode="after")
    def _validate_invariants(self) -> VisualV2:
        s = self.source
        p = self.policy
        d = self.data

        empirical = s.dataset != "atlas_illustrative"
        if empirical != (s.classification == "empirical") or empirical != bool(
            s.indicators
        ):
            raise ValueError("Dataset, classification and indicators disagree")

        cloud = p.cloudImage or p.cloudStructured
        if p.localOnly == cloud or (cloud and p.processing != "approved"):
            raise ValueError("Inconsistent cloud scope")

        # Quarantine EG.CFT.ACCS.ZS irrespective of grants, including case/whitespace aliases
        if any(
            ind.strip().upper() in QUARANTINED_INDICATORS for ind in s.indicators
        ) and p.processing != "staged":
            raise ValueError("Pending source review")

        if not isinstance(d, VisualV2ChartData):
            if empirical:
                raise ValueError("Expected data panels")
            return self

        panel_ids = [x.id for x in d.panels]
        if len(set(panel_ids)) != len(panel_ids) or (
            d.kind == "mixed" and len(d.panels) < 2
        ):
            raise ValueError("Invalid panel layout")

        used: set[str] = set()
        cat_set = set(d.categories)
        per_set = set(d.periods)

        for panel in d.panels:
            if d.kind != "mixed" and d.kind != panel.kind:
                raise ValueError("Wrong panel kind")

            axis_ids = [a.id for a in panel.axes]
            if len(set(axis_ids)) != len(axis_ids):
                raise ValueError("Ambiguous axis or series")

            series_keys = [(y.label, y.indicator, y.axis) for y in panel.series]
            if len(set(series_keys)) != len(series_keys):
                raise ValueError("Ambiguous axis or series")

            axis_units = {a.id: a.unit for a in panel.axes}
            for series in panel.series:
                if axis_units.get(series.axis) != series.unit:
                    raise ValueError("Missing axis or unit mismatch")
                if series.indicator is not None:
                    used.add(series.indicator)
                if empirical != (series.indicator is not None):
                    raise ValueError("Invalid series indicator")

                pt_coords = [(t.category, t.period) for t in series.points]
                if len(set(pt_coords)) != len(pt_coords):
                    raise ValueError("Duplicate point")

                for pt in series.points:
                    if (
                        (pt.category is None and pt.period is None)
                        or (pt.category is not None and pt.category not in cat_set)
                        or (pt.period is not None and pt.period not in per_set)
                    ):
                        raise ValueError("Invalid point coordinates")

        if len(used) != len(s.indicators) or any(
            ind not in used for ind in s.indicators
        ):
            raise ValueError("Unmatched indicator")

        return self


class ManifestArtifactEntry(StrictModel):
    name: LabelStr
    bytes: int = Field(ge=0)
    sha256: DigestStr


class VisualRecoveryManifestV2(StrictModel):
    schemaVersion: Literal["visual-recovery.v2"] = VISUAL_RECOVERY_SCHEMA_VERSION
    packageVersion: LabelStr
    catalogueVersion: DigestStr
    parentPackageFingerprint: DigestStr
    generatorCommit: LabelStr
    builtAtUtc: LabelStr
    counts: dict[str, Any]
    inputs: list[ManifestArtifactEntry] = Field(min_length=1)
    files: list[ManifestArtifactEntry] = Field(min_length=1)
    packageFingerprint: DigestStr
    publicationCommand: NonEmptyTrimmedStr
    rollbackCommand: NonEmptyTrimmedStr

    @model_validator(mode="after")
    def _verify_fingerprint(self) -> VisualRecoveryManifestV2:
        expected = compute_package_fingerprint(
            schema_version=self.schemaVersion,
            package_version=self.packageVersion,
            catalogue_version=self.catalogueVersion,
            parent_package_fingerprint=self.parentPackageFingerprint,
            generator_commit=self.generatorCommit,
            inputs=[e.model_dump() for e in self.inputs],
            files=[e.model_dump() for e in self.files],
        )
        if self.packageFingerprint != expected:
            raise ValueError(
                f"Manifest packageFingerprint mismatch: expected {expected}, got {self.packageFingerprint}"
            )
        return self


def compute_package_fingerprint(
    *,
    schema_version: str,
    package_version: str,
    catalogue_version: str,
    parent_package_fingerprint: str,
    generator_commit: str,
    inputs: list[dict[str, Any]],
    files: list[dict[str, Any]],
) -> str:
    """Compute exact Codex visual-recovery.v2 packageFingerprint.

    SHA-256 of UTF-8 LF-joined lines without final LF:
      schemaVersion
      packageVersion
      catalogueVersion
      parentPackageFingerprint
      generatorCommit
      inputs|<name>|<bytes>|<sha256>  (sorted by ASCII name)
      files|<name>|<bytes>|<sha256>   (sorted by ASCII name)
    """
    lines = [
        schema_version,
        package_version,
        catalogue_version,
        parent_package_fingerprint,
        generator_commit,
    ]
    for group, items in (("inputs", inputs), ("files", files)):
        for entry in sorted(items, key=lambda x: x["name"]):
            lines.append(
                f"{group}|{entry['name']}|{entry['bytes']}|{entry['sha256']}"
            )
    payload = "\n".join(lines).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def canonical_json_bytes(obj: Any) -> bytes:
    """Serialize camelCase UTF-8 JSON without BOM, NaN/Infinity, or omitted nulls."""
    text = json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    return text.encode("utf-8")


def parse_json_strict(raw: bytes) -> Any:
    """Parse UTF-8 JSON rejecting BOM, duplicate keys, and NaN/Infinity."""
    if raw.startswith(b"\xef\xbb\xbf"):
        raise ValueError("UTF-8 BOM is forbidden")

    def _no_dupes(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for k, v in pairs:
            if k in out:
                raise ValueError(f"Duplicate JSON key: {k}")
            out[k] = v
        return out

    def _reject_const(tok: str) -> Any:
        raise ValueError(f"Non-finite JSON constant forbidden: {tok}")

    return json.loads(
        raw.decode("utf-8"),
        object_pairs_hook=_no_dupes,
        parse_constant=_reject_const,
    )


UniqueStrList = Annotated[list[str], AfterValidator(_validate_unique_str_list)]
