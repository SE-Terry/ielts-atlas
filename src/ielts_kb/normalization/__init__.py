import hashlib
import json
import re
from datetime import UTC, datetime
from pathlib import Path

from ielts_kb.acquisition.browser import cfg
from ielts_kb.schemas import Speaking, Vocabulary, Writing


def clean(s):
    return "\n".join(" ".join(line.split()) for line in s.splitlines()).strip()


def rich(v):
    if isinstance(v, str):
        return clean(v)
    parts = []
    for segment in v:
        text = segment[0]
        for kind, *args in segment[1] if len(segment) > 1 else []:
            if kind == "d" and args and isinstance(args[0], dict):
                text = args[0].get("start_date", text)
        parts.append(text)
    return clean("".join(parts))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def stamp(f):
    return datetime.fromtimestamp(f.stat().st_mtime, UTC).isoformat()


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
    args = {
        "id": digest((k + ":" + (rid or json.dumps(raw, sort_keys=True))).encode()),
        "dataset": k,
        "source": "blacktim",
        "source_database_id": db,
        "source_record_id": rid,
        "source_url": url
        or ("https://blacktim.notion.site/" + rid.replace("-", "") if rid else base),
        "acquired_at": ts,
        "raw_properties": raw,
        "body": body or [],
        "attachments": files or [],
    }
    if len(k) == 2:
        return Vocabulary(
            **args,
            cefr_level=k.upper(),
            word=get("word", "phrase", "baseword", "name", "title"),
            is_new={"yes": True, "no": False, "true": True, "false": False}.get(
                (get("new") or "").lower()
            ),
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
        question=get("text", "question", "questions", "title")
        if k == "speaking"
        else get("question", "topic", "title"),
    )
    if date:
        for fmt in ("@%B %d, %Y", "%Y-%m-%d", "%B %d, %Y"):
            try:
                args["report_date"] = datetime.strptime(date, fmt).date()
                break
            except ValueError:
                pass
    if k == "speaking":
        part = number("part")
        topic = get("theme", "topic")
        text = args["question"] or ""
        # Preserve complete Text separately, including headings and cue instructions.
        lines = [
            line.strip()
            for line in re.split(r"\n|(?<=\?)(?=Q\d+:)", text)
            if "?" in line or re.match(r"^(?:\d+ )?(?:What|Do|Should) ", line)
        ]
        return Speaking(
            **args,
            part=part,
            topic=topic,
            years=multi("year"),
            questions=lines if part in (1, 3) else [],
            cue_card=get("cuecard") or (text if part == 2 else None),
            follow_up_questions=(get("followupquestions") or "").splitlines()
            or (lines if part == 3 else []),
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
    query_counts = {}
    page_sizes = []
    templates = set()
    grouped = {}
    group_counts = {}
    pending_files = []
    for f in sorted(Path("data/raw/blacktim", k).glob("*"), key=stamp):
        if f.name.startswith("dom"):
            continue
        d = json.loads(f.read_bytes())
        rm = d.get("recordMap", {})
        expected = d.get("result", {}).get("sizeHint", expected)
        for reducer in d.get("result", {}).get("reducerResults", {}).values():
            if "blockResults" in reducer and not reducer.get("hasMore"):
                for group, result in reducer["blockResults"].items():
                    grouped.setdefault(group, set()).update(result.get("blockIds", []))
                    count = (
                        reducer.get("aggregationResults", {})
                        .get(group, {})
                        .get("aggregationResult", {})
                        .get("value")
                    )
                    if isinstance(count, int):
                        group_counts[group] = count
            if "blockIds" in reducer:
                order.extend(reducer["blockIds"])
                page_sizes.append(len(reducer["blockIds"]))
                if reducer.get("hasMore") is False:
                    exhausted = True
        for id, v in rm.get("collection", {}).items():
            s = v["value"].get("value", {}).get("schema")
            if s:
                schema[id] = s
        for id, v in rm.get("block", {}).items():
            b = v["value"].get("value", {})
            if b.get("is_template"):
                templates.add(id)
                continue
            if b.get("alive"):
                blocks[id] = b
                refs.setdefault(id, []).append(str(f))
                if f.name.startswith("query") and b.get("parent_table") == "collection":
                    query_counts[id] = query_counts.get(id, 0) + 1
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
        queue = list(b.get("content", []))
        visited = set()
        while queue:
            child = queue.pop(0)
            if child in visited:
                continue
            visited.add(child)
            if child not in blocks:
                missing.append(id)
                continue
            block = blocks[child]
            queue[:0] = block.get("content", [])
            if block.get("type") in {"image", "file", "video", "audio", "pdf"}:
                pending_files.append(child)
            text = rich(block.get("properties", {}).get("title", []))
            if text:
                body.append(text)
        try:
            row = make(k, props, raw, stamp(Path(refs[id][0])), id, db, body)
            rows[row.id] = (row, refs[id])
            # Notion can hydrate all remaining group members in a separate sync response.
            if k in {"general-training", "speaking"}:
                group = (
                    f"multi_select:{row.task if k == 'general-training' else row.part}"
                )
                if group in grouped:
                    grouped[group].add(id)
        except (ValueError, TypeError, IndexError) as e:
            errors.append([id, str(e)[:250]])
    group_complete = bool(
        grouped
        and grouped.keys() == group_counts.keys()
        and all(len(ids) == group_counts[name] for name, ids in grouped.items())
        and len(set.union(*grouped.values())) == expected
    )
    return rows, {
        "excluded_templates": sorted(templates),
        "group_counts": group_counts,
        "group_sizes": {g: len(v) for g, v in grouped.items()},
        "schema": {
            db: {key: prop["name"] for key, prop in props.items()}
            for db, props in schema.items()
        },
        "expected": expected,
        "flat_page_sizes": page_sizes,
        "flat_unique_ids": len(set(order)),
        "pending_files": pending_files,
        "repeated_table_ids": sum(n > 1 for n in query_counts.values()),
        "exhausted": bool(
            (group_complete or (exhausted and expected == len(set(order))))
            and expected == len(rows)
        ),
        "missing_ids": sorted(set(missing)),
        "errors": errors,
        "missing_bodies": len(set(missing)),
        "raw_ids": len(rows) + len(errors),
    }
