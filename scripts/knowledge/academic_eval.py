"""Read-only labelled metadata probes. No inference, personal data or reindexing."""

import json
import sys
from pathlib import Path

from audit import query

# query, expected evidence kind, task, skill, expected relevance
CASES = [
    ("overview features", "band_descriptor", "task1", "writing", True),
    ("position ideas", "band_descriptor", "task2", "writing", True),
    ("pronunciation", "band_descriptor", None, "speaking", True),
    ("fluency", "band_descriptor", None, "speaking", True),
    ("research", "dictionary_sense", None, None, True),
    ("grammar", "teaching_guide", None, None, True),
    ("people", "examiner_script", "task1", "writing", False),
    ("technology", "examiner_script", "task2", "writing", False),
    ("letter", "examiner_script", "task1", "writing", False),
    ("headings", "reading_explanation", None, None, True),
    ("distractor", "listening_explanation", None, None, True),
    ("mindset", "textbook", None, None, True),
]


def evaluate():
    results = []
    for terms, kind, task, skill, positive in CASES:
        # All tokens are constants above. The wrapper executes in a read-only transaction.
        clauses = [f"kind='{kind}'", f"tsv @@ plainto_tsquery('english','{terms}')"]
        if skill:
            clauses.append(f"skill='{skill}'")
        if task:
            clauses.extend(
                [
                    f"(task is null or task='{task}')",
                    "(module is null or module='Academic')",
                ]
            )
        sql = "select id from knowledge_chunks where " + " and ".join(clauses)
        rank = f" order by ts_rank_cd(tsv,plainto_tsquery('english','{terms}')) desc,id limit 5"
        prior = query(sql + rank)
        rule = (
            f" and task='{task}' and module='Academic'"
            if task and kind == "examiner_script"
            else ""
        )
        filtered = query(sql + rule + rank)
        results.append(
            {
                "query": terms,
                "kind": kind,
                "task": task,
                "expectEvidence": positive,
                "before": len(prior),
                "after": len(filtered),
                "meetsExpectation": bool(filtered) == positive,
            }
        )
    return results


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(json.dumps(evaluate(), indent=2))
