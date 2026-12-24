import csv
import json
import re
from pathlib import Path

from pypdf import PdfReader

from ielts_kb.acquisition.resources import ROOT, SOURCES, manifest
from ielts_kb.normalization.exams import exams, reference, uid
from ielts_kb.normalization.lexicon import lines
from ielts_kb.normalization.materials import extract
from ielts_kb.schemas.resources import Prompt, Script
from ielts_kb.storage import PROC, records

CAT = Path("data/processed/atlas")
TABLES = [
    "assets",
    "documents",
    "prompts",
    "scripts",
    "sections",
    "tests",
    "groups",
    "items",
    "assessment",
    "phrases",
]


def area(k, r):
    if k == "speaking":
        return "Speaking Part " + str(r["part"])
    return (
        ("Academic" if r["module"] == "academic" else "General Training")
        + " Writing Task "
        + str(r["task"])
    )


def canonical(text, visual=None):
    return uid(" ".join(text.split()), visual)


def add(
    out,
    x,
    n,
    name,
    text,
    ready=True,
    visual=None,
    audio=None,
    label=None,
    category="official_sample",
):
    ref = reference(x, n, name)
    # Different supporting figures can change otherwise identical tasks.
    content = text
    if name.endswith("Writing Task 2"):
        content = re.split(r"(?i)write about the following topic[.:]", content)[-1]
        content = re.split(
            r"(?i)give reasons for your answer|write at least 250", content
        )[0]
    cid = canonical(content, (x["sha256"], n) if visual else None)
    row = Prompt(
        **ref,
        area=name,
        text=text,
        ready=ready,
        category=category,
        visual=visual,
        audio=audio,
        date_label=label,
        canonical_id=cid,
    )
    out["prompts"].append(row.model_dump())
    return row.id


def practice_text(description):
    return (
        f"{description}\n\nSummarise the main features and make relevant comparisons. "
        "Spend about 20 minutes on this task. Write at least 150 words."
    )


def original_practice(out, item, review):
    info = review.get(item["sha256"], {})
    description = info.get("description", "").strip()
    if (
        not info.get("approved")
        or not description
        or item["mime"] not in {"image/png", "image/jpeg"}
        or info.get("visual_type")
        not in {"pie", "line", "bar", "table", "multiple", "process", "map"}
        or not info.get("data")
    ):
        raise ValueError("Incomplete practice review for " + item["key"])
    text = practice_text(description) + "\n\nAtlas original practice"
    add(
        out,
        item,
        1,
        "Academic Writing Task 1",
        text,
        visual=info["visual_type"],
        category="original_practice",
    )
    return {
        "mode": "native",
        "pages": [text + "\n" + json.dumps(info["data"], ensure_ascii=False)],
    }


def legacy(out, docs, ps):
    review_path = ROOT / "legacy-msg/review.json"
    review = json.loads(review_path.read_text()) if review_path.exists() else {}
    for (source, key), x in docs.items():
        if source != "legacy-msg":
            continue
        sha = x["sha256"]
        page = ps[sha][0]
        if "Writing Task 1" in key:
            info = review.get(sha, {})
            if info.get("has_prompt") and page.strip():
                add(
                    out,
                    x,
                    1,
                    "Academic Writing Task 1",
                    practice_text(info["description"])
                    if info.get("description")
                    else page,
                    bool(info.get("description") or info.get("full_instructions"))
                    and not info.get("excluded_reason"),
                    info["visual_type"],
                    label=info.get("reported_label"),
                    category="local_practice_unverified",
                )
        if key.endswith(".xlsx"):
            subject = issue = None
            for n, line in enumerate(page.splitlines()[2:], 3):
                values = line.split("\t")
                if len(values) < 6:
                    continue
                subject = values[0] or subject
                issue = values[1] or issue
                if values[4].strip():
                    out["phrases"].append(
                        {
                            "id": uid(key, n),
                            "asset": sha,
                            "row": n,
                            "topic": subject,
                            "issue": issue,
                            "phrase": values[4],
                            "meaning": values[5] or None,
                        }
                    )


def writing(out, docs, ps):
    questions = {}
    for k, mod, labels in [
        ("academic-writing", "Academic", ["1A", "1B", "1C", "2A", "2B"]),
        ("general-training-writing", "General Training", ["1A", "1B", "2A", "2B"]),
    ]:
        x = docs.get(("ielts", k))
        if not x:
            continue
        pages = ps[x["sha256"]]
        for i, code in enumerate(labels, 3):
            visual = (
                {"1A": "bar", "1B": "line", "1C": "process"}.get(code)
                if mod == "Academic"
                else None
            )
            questions[k, code] = add(
                out, x, i, mod + " Writing Task " + code[0], pages[i - 1], visual=visual
            )
        # These samples are scanned scripts with native examiner text. Keep the image in its PDF.
        first = 9 if mod == "Academic" else 8
        for n in range(first, len(pages) + 1):
            if "Examiner comment" not in pages[n - 1]:
                continue
            text = " ".join(" ".join(pages[first - 1 : n]).split())
            code = re.search(r"Task\s*[–-]?\s*([12][ABC])", text)[1]
            feedback(out, x, first, n, questions[k, code], None, text)
            first = n + 1
    for (k, key), x in docs.items():
        if k == "idp" and "Writing" in key and "Answers" not in key:
            for n, p in enumerate(ps[x["sha256"]], 1):
                m = re.search(
                    r"(Academic|General Training) Writing Task ([12])", p, re.IGNORECASE
                )
                if m:
                    visual = (
                        ("table" if "table below" in p else "bar")
                        if m[1] == "Academic" and m[2] == "1"
                        else None
                    )
                    add(out, x, n, m[0], p, visual=visual)
        if key.startswith("writing-examiner-") or (k == "idp" and "Answers" in key):
            pages = ps[x["sha256"]]
            spans = (
                [(i, i) for i in range(2, len(pages) + 1)]
                if k == "ielts"
                else ([(1, 2)] if "General" in key else [(1, 1), (2, 2)])
            )
            for first, last in spans:
                text = " ".join(" ".join(pages[first - 1 : last]).split())
                match = re.search(
                    r"(?:Candidate Response \d|Sample Script A|Sample Response \d)\s*(.*?)(?:Band score awarded|Examiner comment)",
                    text,
                    re.IGNORECASE,
                )
                ans = match[1].strip() if match else None
                if ans:
                    ans = ans.removeprefix("WRITING TASK 2 ").strip()
                code = (
                    ("1A" if first == 2 else "2A")
                    if key == "writing-examiner-g"
                    else "2A"
                    if "General" in key
                    else None
                )
                feedback(
                    out,
                    x,
                    first,
                    last,
                    questions.get(("general-training-writing", code)),
                    ans,
                    text,
                )
    x = docs.get(("ielts", "speaking"))
    if x:
        for i, n in enumerate([3, 5, 6], 1):
            page = ps[x["sha256"]][n - 1]
            audio = docs.get(("ielts", f"speaking-{i}"), {}).get("sha256")
            add(out, x, n, f"Speaking Part {i}", page, audio=audio)


def feedback(out, x, first, last, qid, answer, text):
    m = re.search(r"Band\s+(\d(?:\.\d)?)\s+(.*)", text)
    if not m:
        return
    row = Script(
        **reference(x, first, "script"),
        question_id=qid,
        answer=answer,
        words=len(answer.split()) if answer else None,
        score=float(m[1]),
        comments=m[2],
        end_page=last,
    )
    out["scripts"].append(row.model_dump())


def baseline_ready(r):
    t = r["question"]
    if "part" in r:
        if r["part"] == 2:
            return len(t.splitlines()) >= 4 and not t.endswith(("：", ":"))
        return bool(r["questions"]) and "?" in t
    if r["task"] == 1:
        return (
            bool(re.search(r"(?i)write (?:a |an )?letter", t))
            and len(t.splitlines()) >= 4
        )
    return t.endswith("?") or bool(re.search(r"(?i)discuss .+opinion[.]?$", t))


def build():
    out = {k: [] for k in TABLES}
    docs = {}
    ps = {}
    private = []
    review_path = ROOT / "atlas-practice/review.json"
    review = json.loads(review_path.read_text()) if review_path.exists() else {}
    for k, s in SOURCES.items():
        for key, x in manifest(k).items():
            if "path" not in x:
                continue
            if s["type"] != "local_directory" and key not in s["resources"]:
                continue
            if x["private"]:
                private.append(dict(**x, **extract(x)))
                continue
            docs[k, key] = x
            sha = x["sha256"]
            text = (
                original_practice(out, x, review)
                if k == "atlas-practice"
                else extract(x)
            )
            if sha not in ps:
                ps[sha] = text["pages"]
                out["assets"].append(
                    {
                        "id": sha,
                        "path": x["path"],
                        "mime": x["mime"],
                        "size": x["size"],
                        "duration": x.get("duration"),
                    }
                )
            version = None
            if x["path"].endswith(".pdf"):
                meta = PdfReader(x["path"]).metadata
                version = meta.get("/CreationDate") if meta else None
            kind = "supplementary"
            if k == "oewn":
                kind = "dictionary"
            elif x.get("duration"):
                kind = "audio"
            elif k == "ielts" and (
                key.endswith(("criteria", "descriptors"))
                or key in ("scoring", "teachers", "teaching-tips")
            ):
                kind = "assessment"
                out["assessment"].append(
                    {
                        "id": uid(k, key),
                        "asset": sha,
                        "topic": key,
                        "version": "Updated May 2023"
                        if key == "writing-band-descriptors"
                        else None,
                        "pdf_created": version,
                    }
                )
            elif k == "atlas-practice":
                kind = "visual"
            elif k == "legacy-msg":
                kind = {
                    ".xlsx": "bilingual phrases",
                    ".jpg": "visual",
                    ".png": "visual",
                    ".docx": "idioms",
                }.get(
                    Path(key).suffix,
                    "reading exercise" if "Reading" in key else "paraphrasing",
                )
            elif k in ("ielts", "idp"):
                kind = "official_sample"
            elif k == "openstax":
                kind = "grammar and writing"
            out["documents"].append(
                {
                    "id": uid(k, key),
                    "source": k,
                    "key": key,
                    "origin": x["origin"],
                    "filename": x["filename"],
                    "asset": sha,
                    "category": kind,
                    "permission": s["permission"],
                    "acquired_at": x["acquired_at"],
                    "pdf_created": version,
                    "pages": ps[sha],
                    "extraction": text["mode"],
                }
            )
    lines(Path("data/private/records.jsonl"), private)
    for k in ("academic-writing-task2", "general-training", "speaking"):
        for r in records(k):
            t = r["question"]

            out["prompts"].append(
                Prompt(
                    id=r["id"],
                    source=k,
                    origin=r["source_url"],
                    area=area(k, r),
                    text=t,
                    category="blacktim_source",
                    canonical_id=canonical(t),
                    ready=baseline_ready(r),
                    original_id=r["source_record_id"],
                ).model_dump()
            )
    legacy(out, docs, ps)
    writing(out, docs, ps)
    exams(out, docs, ps)
    canon = {}
    for row in out["prompts"]:
        canon.setdefault(
            row["canonical_id"], {"id": row["canonical_id"], "text": row["text"]}
        )
    lines(CAT / "canonical_questions.jsonl", canon.values())
    for k, rows in out.items():
        lines(CAT / (k + ".jsonl"), rows)
        if (
            k in ("assets", "assessment", "phrases", "prompts", "items", "scripts")
            and rows
        ):
            with (CAT / (k + ".csv")).open("w", encoding="utf-8-sig", newline="") as f:
                w = csv.DictWriter(f, fieldnames=rows[0])
                w.writeheader()
                w.writerows(rows)
    for k in SOURCES:
        with (PROC / "knowledge-base" / f"{k}.md").open("w") as f:
            print("# " + SOURCES[k]["name"] + "\n\n" + SOURCES[k]["permission"], file=f)
            for doc in out["documents"]:
                if doc["source"] == k:
                    print(
                        "\n## " + doc["filename"] + "\n\n" + doc["origin"] + "\n",
                        file=f,
                    )
                    for n, p in enumerate(doc["pages"], 1):
                        print(f"### Page {n}\n\n{p}", file=f)
    return out
