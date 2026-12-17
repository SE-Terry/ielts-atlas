from typing import Literal

from pydantic import BaseModel, Field


class Entity(BaseModel):
    id: str
    source: str
    origin: str
    asset: str | None = None
    page: int | None = None
    schema_version: Literal[1] = 1


class Prompt(Entity):
    area: str
    text: str = Field(min_length=1)
    category: str
    ready: bool
    visual: str | None = None
    audio: str | None = None
    date_label: str | None = None
    canonical_id: str
    original_id: str | None = None


class Script(Entity):
    question_id: str | None
    author_type: str = "official_exam_candidate"
    answer: str | None
    words: int | None
    score: float | None = Field(None, ge=0, le=9)
    criteria_scores: dict | None = None
    comments: str
    end_page: int


class Section(Entity):
    test_id: str | None = None
    area: str
    end_page: int
    passage: str | None = None
    transcript: str | None = None
    audio: str | None = None
    key_asset: str
    key_text: str


class Group(BaseModel):
    id: str
    section_id: str
    instructions_and_items: str
    kind: str
    first: int
    last: int
    ready: bool
