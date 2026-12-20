"""Render the original reader companion. Run using uv run --with reportlab."""

import os
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile

from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

root = Path(os.environ["TEXTBOOK_ROOT"]) / "original"
root.mkdir(parents=True, exist_ok=True)
buffer = BytesIO()
guide = Canvas(buffer, pagesize=(540, 690), invariant=1)
guide.setTitle("A field guide to evidence")
for number, (heading, lead, example, task) in enumerate(
    [
        (
            "Read for a decision",
            "Before you scan a passage, decide what kind of fact would settle the question. A claim about cost needs a price, a comparison or a statement that something is free.",
            "A notice says the gallery is open on Sundays and entry is free for students. It tells us nothing about what other visitors pay. Free for students does not mean free for everyone.",
            "Write one claim supported by the notice and one claim it leaves open. Underline the smallest phrase that supports the first claim.",
        ),
        (
            "Listen for corrections",
            "A speaker can give several plausible values. Wait for the end of a correction before you settle on the answer. A pause alone does not signal a change.",
            "We planned to meet at the theatre, but the entrance is closed. Meet at the bookshop instead. The two places have different roles. One is the abandoned plan and one is the meeting point.",
            "Play a recording twice. First note each possible answer. Then write the words that helped you reject the earlier choices.",
        ),
        (
            "Qualify a conclusion",
            "When writing or speaking, match the strength of your claim to the evidence. A sample can suggest a pattern without establishing a cause.",
            "In a survey of two classes, more cyclists arrived early. A careful summary says that early arrival was more common among cyclists in these classes. It leaves open the effect of distance.",
            "Draft a two-sentence summary of an observation from your day. Add one limit on what it shows, then read your answer aloud.",
        ),
    ],
    1,
):
    guide.setFillColorRGB(0.08, 0.24, 0.22)
    guide.rect(0, 610, 540, 80, fill=1, stroke=0)
    guide.setFillColorRGB(1, 1, 1)
    guide.setFont("Helvetica-Bold", 12)
    guide.drawString(42, 645, "IELTS ATLAS     /     A FIELD GUIDE TO EVIDENCE")
    guide.drawRightString(496, 645, str(number))
    guide.setFillColorRGB(0.08, 0.24, 0.22)
    guide.setFont("Times-Bold", 30)
    guide.drawString(42, 550, heading)
    y = 503
    for label, text in [
        ("Method", lead),
        ("Worked example", example),
        ("Try it", task),
    ]:
        guide.setFont("Helvetica-Bold", 14)
        guide.drawString(42, y, label)
        y -= 28
        guide.setFont("Times-Roman", 16)
        for line in simpleSplit(text, "Times-Roman", 16, 450):
            guide.drawString(42, y, line)
            y -= 22
        y -= 22
    assert y > 10
    guide.showPage()
guide.save()
with NamedTemporaryFile(dir=root, delete=False) as out:
    out.write(buffer.getvalue())
Path(out.name).replace(root / "field-guide.pdf")
