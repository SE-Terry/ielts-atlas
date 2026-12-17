"""Build a local subset of the CC BY 4.0 Open English Wordnet XML release."""

import gzip
import json
import re
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

from ielts_kb.acquisition.resources import manifest
from ielts_kb.storage import dump, records

LEX = Path("data/enrichment/vocabulary")
LEVELS = ("b1", "b2", "c1", "c2")
POS = {"noun": "n", "adjective": "a", "verb": "v", "phrasal verb": "v", "adverb": "r"}


def norm(text):
    return " ".join(text.casefold().split())


def lines(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with tmp.open("w") as f:
        for r in rows:
            print(json.dumps(r, ensure_ascii=False), file=f)
    tmp.replace(path)


def enrich():
    item = manifest("oewn").get("2026", {})
    if not item.get("path"):
        return
    rows = [r for k in LEVELS for r in records(k)]
    target = {norm(r["word"]) for r in rows}
    lemmas = defaultdict(list)
    synonyms = defaultdict(list)
    senses = {}
    wanted = set()
    with gzip.open(item["path"]) as src:
        for _, node in ET.iterparse(src):
            if node.tag == "LexicalEntry":
                lemma = node.find("Lemma")
                name = lemma.attrib["writtenForm"]
                pos = lemma.attrib["partOfSpeech"].replace("s", "a")
                ids = [s.attrib["synset"] for s in node.findall("Sense")]
                for sid in ids:
                    synonyms[sid].append(name)
                if norm(name) in target:
                    wanted.update(ids)
                    lemmas[norm(name)].append(
                        {
                            "id": node.attrib["id"],
                            "lemma": name,
                            "pos": pos,
                            "senses": ids,
                            "ipa": [
                                {"variety": p.get("variety"), "text": p.text}
                                for p in lemma.findall("Pronunciation")
                            ],
                            "forms": [
                                f.get("writtenForm") for f in node.findall("Form")
                            ],
                        }
                    )
                node.clear()
            elif node.tag == "Synset":
                sid = node.attrib["id"]
                if sid in wanted:
                    senses[sid] = {
                        "id": sid,
                        "source": "oewn",
                        "asset": item["sha256"],
                        "definitions": [
                            d.text for d in node.findall("Definition") if d.text
                        ],
                        "examples": [e.text for e in node.findall("Example") if e.text],
                        "members": synonyms[sid],
                    }
                node.clear()
    matches = []
    for r in rows:
        name = norm(r["word"])
        pos = POS.get(r["part_of_speech"])
        opts = [l for l in lemmas.get(name, []) if not pos or l["pos"] == pos]
        ids = sorted({i for l in opts for i in l["senses"]})
        guide = norm(r["guideword"] or "")
        hits = [
            i
            for i in ids
            if guide
            and re.search(
                r"\b" + re.escape(guide) + r"\b",
                norm(" ".join(senses[i]["members"] + senses[i]["definitions"])),
            )
        ]
        status = "unmatched"
        if ids:
            status = "multiple_candidates" if len(ids) > 1 else "requires_review"
            if pos and len(opts) == 1 and opts[0]["lemma"] == r["word"]:
                if len(ids) == 1 and not guide:
                    status = "exact_match"
                elif len(hits) == 1:
                    status = "probable_match"
        matches.append(
            {
                "id": r["id"],
                "level": r["cefr_level"],
                "word": r["word"],
                "guideword": r["guideword"],
                "part_of_speech": r["part_of_speech"],
                "status": status,
                "sense_id": ids[0] if status == "exact_match" else None,
                "guide_hits": hits,
                "candidate_ids": ids,
                "lexeme_ids": [l["id"] for l in opts],
            }
        )
    lines(LEX / "senses.jsonl", senses.values())
    lines(LEX / "lexemes.jsonl", (l for group in lemmas.values() for l in group))
    lines(LEX / "matches.jsonl", matches)
    report = {
        "source": item,
        "license": "Open English Wordnet 2026, CC BY 4.0, derived from Princeton WordNet. Filtered and linked by IELTS Atlas.",
        "attempted": len(rows),
        "statuses": dict(Counter(r["status"] for r in matches)),
        "senses": len(senses),
        "with_examples": sum(bool(s["examples"]) for s in senses.values()),
        "lexemes_with_ipa": sum(
            bool(l["ipa"]) for group in lemmas.values() for l in group
        ),
        "resolved_with_examples": sum(
            bool(senses[r["sense_id"]]["examples"]) for r in matches if r["sense_id"]
        ),
        "resolved_with_ipa": sum(
            any(l["ipa"] for l in lemmas[norm(r["word"])] if l["id"] in r["lexeme_ids"])
            for r in matches
            if r["sense_id"]
        ),
    }
    dump(Path("reports/vocabulary-enrichment-report.json"), report)
    return report
