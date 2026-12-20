"""Render Atlas original listening prompts locally. Never attach transcript metadata."""

import argparse
import json
import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

COURSES = Path(__file__).resolve().parents[1] / "courses"
RATES = {"foundation": 128, "developing": 138, "intermediate": 150, "advanced": 161}


GUIDE = (
    "field-guide.mp3",
    "We planned to meet at the theatre, but the entrance is closed. Meet at the bookshop instead.",
    138,
)


def tracks():
    seen = {GUIDE[0]}
    for path in sorted(COURSES.glob("*.json")):
        course = json.loads(path.read_text())
        for unit in course["units"]:
            for lesson in unit["lessons"]:
                for activity in lesson["activities"]:
                    if "audio" not in activity:
                        continue
                    name = activity["audio"]
                    transcript = activity["explanation"].partition("\n\nTranscript: ")[
                        2
                    ]
                    if (
                        not re.fullmatch(r"[a-z][a-z0-9-]*\.mp3", name)
                        or name in seen
                        or not transcript
                    ):
                        raise ValueError(f"Invalid track for {activity['id']}")
                    seen.add(name)
                    yield name, transcript, RATES[course["id"]]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output", type=Path, default=Path("/mnt/data/ielts-atlas/textbooks/original")
    )
    folder = parser.parse_args().output
    items = [*tracks(), GUIDE]
    folder.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder) as work:
        wav = Path(work) / "clip.wav"
        for name, transcript, rate in items:
            mp3 = Path(work) / name
            subprocess.run(
                ["espeak-ng", "-v", "en-gb", "-s", str(rate), "-w", wav, "--stdin"],
                input=transcript,
                text=True,
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v",
                    "error",
                    "-i",
                    wav,
                    "-map_metadata",
                    "-1",
                    "-ac",
                    "1",
                    "-b:a",
                    "64k",
                    mp3,
                ],
                check=True,
            )
            os.replace(mp3, folder / name)
            print(name)


if __name__ == "__main__":
    main()
