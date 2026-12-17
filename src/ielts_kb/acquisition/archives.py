import csv
import io
import re
import uuid
import zipfile
from pathlib import Path

from ielts_kb.acquisition.browser import save
from ielts_kb.normalization import make, stamp


def ingest(path, dataset=None):
    if path.is_dir() and (path / dataset).is_dir():
        path = path / dataset
    for f in sorted(path.iterdir() if path.is_dir() else [path]):
        if f.suffix.lower() in (".zip", ".csv"):
            save(
                Path("data/raw/notion-exports") / (dataset or "auto"),
                f.name,
                f.read_bytes(),
            )


def members(data, name):
    if zipfile.is_zipfile(io.BytesIO(data)):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for item in z.infolist():
                if not item.is_dir():
                    if item.filename.endswith(".zip"):
                        yield from members(z.read(item), item.filename)
                    else:
                        yield item.filename, z.read(item)
    else:
        yield name, data


def exported(k, rows, stats):
    # Use the original numeric property and prompt together when CSV omits page UUIDs.
    def key(raw, title):
        num = raw.get("Id", raw.get("ID", raw.get("DFlx", raw.get("x=^\\"))))
        if isinstance(num, list):
            num = num[0][0]
        return str(num), " ".join(title.split())

    known = {
        key(row.raw_properties, getattr(row, "question", None) or row.word): id
        for id, (row, _) in rows.items()
    }
    for f in sorted(Path("data/raw/notion-exports", k).glob("*")):
        files = dict(members(f.read_bytes(), f.name[:-65]))
        for name, data in files.items():
            if not name.lower().endswith(".csv"):
                continue
            reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
            if not {
                "Topic",
                "Question",
                "Title",
                "Base Word",
                "Word",
                "Phrase",
                "\ufeffBase Word",
                "Questions",
                "Text",
            }.intersection(reader.fieldnames or []):
                stats["errors"].append([name, "No question column"])
                continue
            if len(k) == 2 and not {
                "Base Word",
                "Word",
                "Phrase",
                "\ufeffBase Word",
            }.intersection(reader.fieldnames):
                stats["errors"].append([name, "Wrong vocabulary export"])
                continue
            for i, raw in enumerate(reader, 2):
                ref = f"{f}#{name}:{i}"
                try:
                    url = raw.get("URL") or raw.get("Source URL")
                    rid = raw.get("Page ID") or raw.get("Record ID")
                    if url and not rid:
                        m = re.search(r"([0-9a-f]{32})(?:[?#]|$)", url)
                        if m:
                            rid = m[1]
                    if rid and re.fullmatch("[0-9a-f]{32}", rid):
                        rid = str(uuid.UUID(rid))
                    row = make(k, raw, raw, stamp(f), rid, url=url)
                    match = key(raw, getattr(row, "question", None) or row.word)
                    id = (
                        known.get(match, row.id)
                        if not rid and match[0] != "None"
                        else row.id
                    )
                    if id in rows:
                        rows[id][1].append(ref)
                        row = rows[id][0]
                    else:
                        rows[id] = (row, [ref])
                    known[match] = id
                    for md, body in files.items():
                        if not md.endswith(".md"):
                            continue
                        if (rid and rid.replace("-", "") in md) or body.decode(
                            "utf-8-sig"
                        ).splitlines()[:1] == [
                            "# " + (getattr(row, "question", None) or row.word)
                        ]:
                            text = body.decode("utf-8-sig")
                            if text not in row.body:
                                row.body.append(text)
                            import posixpath
                            from urllib.parse import unquote

                            for rel in re.findall(r"\]\(([^)]+)\)", text):
                                target = posixpath.normpath(
                                    posixpath.join(posixpath.dirname(md), unquote(rel))
                                )
                                if target in files and not target.endswith(
                                    (".csv", ".md")
                                ):
                                    path = str(
                                        save(
                                            Path("data/attachments"),
                                            "file",
                                            files[target],
                                        )
                                    )
                                    if path not in row.attachments:
                                        row.attachments.append(path)
                except (ValueError, TypeError, IndexError, KeyError) as e:
                    stats["errors"].append([ref, str(e)[:250]])
