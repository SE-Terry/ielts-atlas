import json
from pathlib import Path
from typing import Annotated

import typer
from rich import print

from ielts_kb import storage, validation
from ielts_kb.acquisition import resources, textbooks
from ielts_kb.acquisition.archives import ingest
from ielts_kb.acquisition.browser import collect
from ielts_kb.normalization import catalog, lexicon
from ielts_kb.validation import expansion

app = typer.Typer(pretty_exceptions_show_locals=False)
app.add_typer(textbooks.app, name="textbooks")


@app.command()
def normalize():
    print(storage.normalize())
    if resources.ROOT.exists():
        catalog.build()
        if resources.manifest("oewn"):
            lexicon.enrich()


@app.command()
def export():
    storage.export()


@app.command()
def validate():
    report = validation.validate()
    if catalog.CAT.exists():
        result = expansion.validate()
        print(result)
        if not result["passed"]:
            raise typer.Exit(1)
    else:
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
    f = Path("reports/phase2-acquisition-report.json")
    if not f.exists():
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
    if source in resources.SOURCES:
        resources.acquire(source)
        return
    if dataset not in ["all", *storage.cfg["blacktim"]] or source != "blacktim":
        raise typer.BadParameter("Unknown BlackTim dataset")
    try:
        collect(list(storage.cfg["blacktim"]) if dataset == "all" else [dataset])
    except KeyboardInterrupt:
        raise typer.Exit(130)


@app.command()
def run(phase: int = 1):
    if phase == 2:
        for k in resources.SOURCES:
            resources.acquire(k)
    elif phase == 1:
        acquire(resume=True)
    else:
        raise typer.BadParameter("Phase must be 1 or 2")
    rebuild()


@app.command()
def inspect():
    from ielts_kb.normalization import read_browser

    for k in storage.cfg["blacktim"]:
        print(k, read_browser(k)[1])


sources = typer.Typer()
app.add_typer(sources, name="sources")


@sources.command("inspect")
def list_sources():
    print(expansion.source_inventory())


@app.command()
def coverage():
    f = Path("reports/coverage-report.md")
    if f.exists():
        print(f.read_text())
    else:
        status()


@app.command()
def enrich(category: str):
    if category != "vocabulary":
        raise typer.BadParameter("Only vocabulary is supported")
    resources.acquire("oewn")
    print(lexicon.enrich())
    if catalog.CAT.exists():
        export()
        validate()
