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
            "loadPageChunk",
        ):
            return
        if r.status != 200:
            log(k, error=r.status)
            state["error"] = r.status
            return
        try:
            data = r.body()
            d = json.loads(data)
            save(folder, name, data)
            result = d.get("result", {})
            if result.get("sizeHint"):
                state["expected"] = result["sizeHint"]
            for id, obj in d.get("recordMap", {}).get("block", {}).items():
                v = obj["value"].get("value", {})
                if v.get("parent_table") == "collection" and v.get("alive"):
                    ids.add(id)
            log(k, response=name, count=len(ids), **state)
        except (ValueError, TypeError, KeyError, Error) as e:
            log(k, error=str(e))

    page.on("response", capture)
    try:
        r = page.goto(url, wait_until="domcontentloaded", timeout=45000)
        log(k, url=url, status=r.status, retry_after=r.headers.get("retry-after"))
        if r.status == 429:
            page.wait_for_timeout(60000 if os.getenv("SHOW_BROWSER") else 15000)
            if not ids:
                log(k, title=page.title(), error="rate limited")
                return (
                    int(r.headers.get("retry-after") or 0)
                    if r.headers.get("retry-after", "").isdigit()
                    else 0
                )
        elif r.status != 200:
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
            if idle >= 6:
                break
            more = page.get_by_text("Load more", exact=True)
            if more.count() and more.first.is_visible():
                more.first.click(timeout=4000)
            else:
                page.evaluate(
                    "document.querySelectorAll('.notion-scroller').forEach(x=>x.scrollTop=x.scrollHeight)"
                )
        log(k, error="stalled", count=len(ids))
    except Error as e:
        log(k, error=str(e)[:200])
    finally:
        page.close()
    return False


def collect(keys):
    from ielts_kb.normalization import read_browser

    with sync_playwright() as p:
        engine = p.chromium.launch(
            channel="chrome", headless=not os.getenv("SHOW_BROWSER")
        )
        b = engine.new_context()
        for k in keys:
            _rows, stats = read_browser(k)
            if not stats["exhausted"]:
                for attempt in range(3):
                    url = cfg["alternate" if attempt != 1 else "blacktim"][k]
                    result = fetch(b, k, url)
                    if result is True:
                        break
                    if attempt < 2:
                        time.sleep(max(int(result), 90 * 2**attempt))
                _rows, stats = read_browser(k)
            if stats["exhausted"]:
                for rid in stats["missing_ids"]:
                    time.sleep(12)
                    if (
                        fetch(
                            b,
                            k,
                            "https://blacktim.notion.site/" + rid.replace("-", ""),
                            True,
                        )
                        is not True
                    ):
                        break
        engine.close()
