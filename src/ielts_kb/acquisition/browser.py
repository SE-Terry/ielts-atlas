import hashlib
import json
import os
import time
from pathlib import Path

import yaml
from playwright.sync_api import Error, sync_playwright

cfg = yaml.safe_load(Path("config/sources.yaml").read_text())


def save(folder, name, data):
    folder.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha256(data).hexdigest()
    path = folder / (name + "-" + h)
    if not path.exists():
        path.write_bytes(data)
    return path


def log(k, **kw):
    Path("logs").mkdir(exist_ok=True)
    row = json.dumps(dict(time=time.time(), dataset=k, **kw))
    print(row, flush=True)
    with open("logs/events.jsonl", "a") as f:
        print(row, file=f)


def fetch(browser, k, url, nested=False):
    folder = Path("data/raw/blacktim") / k
    page = browser.new_page()
    ids = set()
    state = {}

    def capture(r):
        name = r.url.split("/")[-1].split("?")[0]
        if name not in (
            "queryCollection",
            "loadCachedPageChunkV2",
            "syncRecordValues",
            "syncRecordValuesSpaceInitial",
            "loadPageChunk",
        ):
            return
        if r.status != 200:
            log(k, error=r.status, retry_after=r.headers.get("retry-after"))
            state["error"] = r.status
            return
        try:
            data = r.body()
            d = json.loads(data)
            for obj in d.get("recordMap", {}).get("collection", {}).values():
                schema = obj["value"].get("value", {}).get("schema", {})
                if schema:
                    log(k, schema={v["name"]: v["type"] for v in schema.values()})
            if name == "syncRecordValuesSpaceInitial" and not any(
                obj["value"].get("value", {}).get("parent_table") == "collection"
                for obj in d.get("recordMap", {}).get("block", {}).values()
            ):
                return
            save(folder, name, data)
            result = d.get("result", {})
            if result.get("sizeHint"):
                state["expected"] = result["sizeHint"]
            for id, obj in d.get("recordMap", {}).get("block", {}).items():
                v = obj["value"].get("value", {})
                if (
                    v.get("parent_table") == "collection"
                    and v.get("alive")
                    and not v.get("is_template")
                ):
                    ids.add(id)
            log(k, response=name, count=len(ids), **state)
        except (ValueError, TypeError, KeyError, Error) as e:
            log(k, error=str(e))

    page.on("response", capture)
    try:
        r = page.goto(url, wait_until="domcontentloaded", timeout=45000)
        log(k, url=url, status=r.status, retry_after=r.headers.get("retry-after"))
        if r.status != 200:
            return False
        if nested:
            page.wait_for_timeout(5000)
            return bool(ids)
        prev = -1
        idle = 0
        for _ in range(500):
            page.wait_for_timeout(2500)
            if state.get("error"):
                break
            if ids and len(ids) == state.get("expected"):
                return True
            idle = idle + 1 if prev == len(ids) else 0
            prev = len(ids)
            if idle >= (8 if ids else 24):
                break
            more = page.get_by_text("Load more", exact=True)
            if more.count() and more.first.is_visible():
                more.first.click(timeout=4000)
            else:
                page.evaluate(
                    "document.querySelectorAll('.notion-scroller').forEach(x=>x.scrollTop=x.scrollHeight)"
                )
        log(
            k,
            error="stalled",
            count=len(ids),
            end=page.locator("body").inner_text()[-150:],
        )
    except Error as e:
        log(k, error=str(e)[:200])
    finally:
        page.close()
    return False


def cooldown():
    from email.utils import parsedate_to_datetime

    path = Path("logs/events.jsonl")
    if not path.exists():
        return
    until = 0
    for line in path.read_text().splitlines():
        event = json.loads(line)
        wait = event.get("retry_after") or (
            "120" if 429 in (event.get("error"), event.get("status")) else "15"
        )
        deadline = (
            event["time"] + int(wait)
            if wait.isdigit()
            else parsedate_to_datetime(wait).timestamp()
        )
        until = max(until, deadline)
    time.sleep(max(0, until - time.time()))


def collect(keys):
    from ielts_kb.normalization import read_browser

    work = {}
    for k in keys:
        _, stats = read_browser(k)
        if not stats["exhausted"] or stats["missing_ids"]:
            work[k] = stats
    if not work:
        return
    with sync_playwright() as p:
        engine = p.chromium.launch(
            channel="chrome", headless=not os.getenv("SHOW_BROWSER")
        )
        b = engine.new_context()
        for k, stats in work.items():
            if not stats["exhausted"]:
                cooldown()
                fetch(b, k, cfg["alternate"].get(k, cfg["blacktim"][k]))
                _, stats = read_browser(k)
            if stats["exhausted"]:
                for rid in stats["missing_ids"]:
                    cooldown()
                    if not fetch(
                        b,
                        k,
                        "https://blacktim.notion.site/" + rid.replace("-", ""),
                        True,
                    ):
                        break
        engine.close()
