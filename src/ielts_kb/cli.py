import json
from pathlib import Path
from typing import Annotated

import typer
from rich import print

from ielts_kb import storage, validation
from ielts_kb.acquisition.archives import ingest
from ielts_kb.acquisition.browser import collect

app = typer.Typer(pretty_exceptions_show_locals=False)


@app.command()
def normalize():
    print(storage.normalize())


@app.command()
def export():
    storage.export()


@app.command()
def validate():
    report = validation.validate()
    print(report)
    if report["status"] != "complete":
        raise typer.Exit(1)


@app.command()
def rebuild():
    normalize()
    export()
    validate()


@app.command()
def status():
    f = Path("reports/acquisition-report.json")
    print(json.loads(f.read_text()) if f.exists() else "No report")


@app.command()
def import_notion(
    input: Annotated[Path, typer.Option(exists=True)], dataset: str = storage.K
):
    if dataset not in storage.cfg["blacktim"]:
        raise typer.BadParameter("Unknown dataset")
    ingest(input, dataset)


@app.command()
def acquire(source: str = "blacktim", dataset: str = "all", resume: bool = False):
    if dataset not in ["all", *storage.cfg["blacktim"]] or source != "blacktim":
        raise typer.BadParameter("Unknown BlackTim dataset")
    try:
        collect(list(storage.cfg["blacktim"]) if dataset == "all" else [dataset])
    except KeyboardInterrupt:
        raise typer.Exit(130)


@app.command()
def run():
    acquire(resume=True)
    rebuild()


@app.command()
def inspect():
    from ielts_kb.normalization import read_browser

    for k in storage.cfg["blacktim"]:
        print(k, read_browser(k)[1])
