import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from ielts_kb.acquisition.browser import cfg
from ielts_kb.schemas import Speaking, Vocabulary, Writing


def clean(s):
    return "\n".join(" ".join(line.split()) for line in s.splitlines()).strip()


def rich(v):
    if isinstance(v, str):
        return clean(v)
    return clean("".join(seg[0] for seg in v))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def stamp(f):
    return datetime.fromtimestamp(f.stat().st_mtime, timezone.utc).isoformat()


def make(k, fields, raw, ts, rid=None, db=None, body=None, files=None, url=None):
    p = {
        re.sub("[^a-z0-9]", "", name.lower()): rich(v)
        for name, v in fields.items()
        if v
    }

    def get(*names):
        return next((p[n] for n in names if p.get(n)), None)

    def multi(*names):
        return [x.strip() for x in (get(*names) or "").split(",") if x.strip()]

    def number(n):
        m = re.search(r"\b([123])\b", get(n) or "")
        return int(m[1]) if m else None

    base = cfg["blacktim"][k]
    args = dict(
        id=digest((k + ":" + (rid or json.dumps(raw, sort_keys=True))).encode()),
        dataset=k,
        source="blacktim",
        source_database_id=db,
        source_record_id=rid,
        source_url=url
        or ("https://blacktim.notion.site/" + rid.replace("-", "") if rid else base),
        acquired_at=ts,
        raw_properties=raw,
        body=body or [],
        attachments=files or [],
    )
    if len(k) == 2:
        return Vocabulary(
            **args,
            cefr_level=k.upper(),
            word=get("word", "name", "title"),
            base_word=get("baseword"),
            guideword=get("guideword"),
            part_of_speech=get("partofspeech", "pos"),
            topics=multi("topics", "topic"),
            definitions=[get("definition", "definitions")]
            if get("definition", "definitions")
            else [],
            examples=[get("example", "examples")] if get("example", "examples") else [],
            related_words=multi("relatedwords"),
        )
    date = get("reportdate")
    args.update(
        keywords=multi("keywords"),
        report_date_raw=date,
        question=get("question", "topic", "title"),
    )
    if date:
        for fmt in ("@%B %d, %Y", "%Y-%m-%d", "%B %d, %Y"):
            try:
                args["report_date"] = datetime.strptime(date, fmt).date()
                break
            except ValueError:
                pass
    if k == "speaking":
        return Speaking(
            **args,
            part=number("part"),
            topic=get("topic"),
            cue_card=get("cuecard"),
            follow_up_questions=(get("followupquestions") or "").splitlines(),
        )
    return Writing(
        **args,
        module="academic" if k.startswith("academic") else "general-training",
        task=2 if k.startswith("academic") else number("task"),
        themes=multi("theme", "themes"),
        subtopics=multi("subtopic", "subtopics"),
        question_types=multi("questiontypes", "questiontype"),
    )


def read_browser(k):
    schema = {}
    blocks = {}
    refs = {}
    expected = None
    exhausted = False
    order = []
    for f in sorted(Path("data/raw/blacktim", k).glob("*"), key=stamp):
        if f.name.startswith("dom"):
            continue
        d = json.loads(f.read_bytes())
        rm = d.get("recordMap", {})
        expected = d.get("result", {}).get("sizeHint", expected)
        for reducer in d.get("result", {}).get("reducerResults", {}).values():
            if "blockIds" in reducer:
                order.extend(reducer["blockIds"])
                if reducer.get("hasMore") is False:
                    exhausted = True
        for id, v in rm.get("collection", {}).items():
            s = v["value"].get("value", {}).get("schema")
            if s:
                schema[id] = s
        for id, v in rm.get("block", {}).items():
            b = v["value"].get("value", {})
            if b.get("alive"):
                blocks[id] = b
                refs.setdefault(id, []).append(str(f))
    rows = {}
    errors = []
    missing = []
    for id in dict.fromkeys(order + list(blocks)):
        b = blocks.get(id, {})
        if b.get("parent_table") != "collection" or b.get("type") != "page":
            continue
        db = b["parent_id"]
        raw = b.get("properties", {})
        props = {
            schema.get(db, {}).get(key, {}).get("name", key): v
            for key, v in raw.items()
        }
        body = []
        for child in b.get("content", []):
            if child not in blocks:
                missing.append(id)
                continue
            body.append(rich(blocks[child].get("properties", {}).get("title", [])))
        try:
            row = make(k, props, raw, stamp(Path(refs[id][0])), id, db, body)
            rows[row.id] = (row, refs[id])
        except (ValueError, TypeError, IndexError) as e:
            errors.append([id, str(e)[:250]])
    return rows, dict(
        expected=expected,
        exhausted=bool(exhausted and expected == len(rows)),
        missing_ids=sorted(set(missing)),
        errors=errors,
        missing_bodies=len(set(missing)),
        raw_ids=len(rows) + len(errors),
    )
