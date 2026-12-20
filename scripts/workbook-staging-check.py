"""Dry-run the real publication boundary with a private synthetic excerpt only."""

import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from pypdf import PdfWriter


def run():
    root = Path("/mnt/data/ielts-atlas/textbooks")
    with TemporaryDirectory(dir=root / "staging") as tmp:
        private = Path(tmp)
        (private / "inbox").mkdir()
        shutil.copytree(root / "original", private / "original")
        pdf = private / "inbox" / "synthetic.pdf"
        writer = PdfWriter()
        writer.append(root / "original" / "field-guide.pdf", pages=[0, 1])
        writer.write(pdf)
        manifest = private / "manifest.json"
        entry = {
            "id": "synthetic",
            "title": "Local rights gate test",
            "bookId": "mindset-1",
            "isbn": "9781009280297",
            "source": pdf.name,
            "category": "supplementary",
            "sha256": hashlib.sha256(pdf.read_bytes()).hexdigest(),
            "rightsEvidence": "Synthetic Atlas fixture only, never publish",
            "reviewer": "local-test",
            "rightsReviewed": True,
            "studentMaterialOnly": True,
            "allowExtraction": True,
            "contentReviewed": True,
            "allowDisplay": True,
            "displayPages": [1],
        }
        manifest.write_text(json.dumps([entry]))
        subprocess.run(["ielts-kb", "textbooks", "rebuild", "--root", tmp], check=True)
        command = [
            "node",
            "--env-file=.env.e2e",
            "--import",
            "tsx",
            "--eval",
            """const url=new URL(process.env.DATABASE_URL);
            if(url.host!=='127.0.0.1:55461'||!['/atlas_workbook_e2e','/atlas_integration_e2e'].includes(url.pathname)) throw Error('Wrong database');
            process.argv.push('--dry-run','--publish-reviewed');
            import('./scripts/workbook-import.ts')""",
        ]
        env = dict(os.environ, TEXTBOOK_ROOT=tmp)
        subprocess.run(command, check=True, env=env)
        report = json.loads(Path("reports/phase6a-content-validation.json").read_text())
        assert report["assets"] == 9 and report["dryRun"]
        entry["allowDisplay"] = False
        manifest.write_text(json.dumps([entry]))
        failure = subprocess.run(command, env=env, capture_output=True, check=False)
        assert failure.returncode and b"Stale" in failure.stderr
        print("Revoked permission blocked the previously staged page.")


if __name__ == "__main__":
    report = Path("reports/phase6a-content-validation.json")
    before = report.read_bytes() if report.is_file() else None
    try:
        run()
    finally:
        if before is not None:
            report.write_bytes(before)
        else:
            report.unlink(missing_ok=True)
