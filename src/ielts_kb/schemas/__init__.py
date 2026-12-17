from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class Record(BaseModel):
    schema_version: Literal[1] = 1
    id: str
    dataset: str
    source: str
    source_database_id: str | None = None
    source_record_id: str | None = None
    source_url: str
    acquired_at: datetime
    raw_properties: dict
    attachments: list[str] = []
    body: list[str] = []


class Question(Record):
    question: str = Field(min_length=1)
    report_date: date | None = None
    report_date_raw: str | None = None
    keywords: list[str] = []


class Writing(Question):
    module: Literal["academic", "general-training"]
    skill: Literal["writing"] = "writing"
    task: Literal[1, 2]
    themes: list[str] = []
    subtopics: list[str] = []
    question_types: list[str] = []


class Speaking(Question):
    part: Literal[1, 2, 3]
    topic: str | None = None
    years: list[str] = []
    questions: list[str] = []
    cue_card: str | None = None
    follow_up_questions: list[str] = []


class Vocabulary(Record):
    cefr_level: Literal["B1", "B2", "C1", "C2"]
    word: str = Field(min_length=1)
    is_new: bool | None = None
    base_word: str | None = None
    guideword: str | None = None
    part_of_speech: str | None = None
    topics: list[str] = []
    definitions: list[str] = []
    examples: list[str] = []
    related_words: list[str] = []
