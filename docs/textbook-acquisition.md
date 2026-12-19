# Acquiring reviewed resources

Run from the repository root with uv, Python 3.12+, Poppler (`pdftotext`) and FFmpeg (`ffprobe`). Discovery reads the curated catalog offline. See [source decisions](textbook-source-policy.md) before preparing files.

```sh
uv run ielts-kb textbooks discover
uv run ielts-kb textbooks status
install -d -m 700 /mnt/data/ielts-atlas/textbooks/{inbox,objects,extracted}
```

Use a private, operator-owned directory outside the repository. Pass `--root /absolute/private/path` after each command to override the default. Keep manifests, file names, grants, extracted text and hashes private. Use one writer at a time.

Place authorized files in `inbox/` and record the reviewed SHA-256 from `sha256sum`. Create `manifest.json` under the root with mode 600. Missing or empty-array manifests mean zero approved resources. This incomplete example deliberately fails review.

```json
[
  {
    "id": "example-excerpt",
    "bookId": "mindset-1",
    "isbn": "9781009280297",
    "title": "Example excerpt",
    "category": "student-book",
    "source": "excerpt.pdf",
    "sha256": "replace-with-reviewed-lowercase-sha256",
    "reviewer": "replace-with-reviewer",
    "rightsEvidence": "replace-with-private-grant-reference-and-scope",
    "rightsReviewed": false,
    "studentMaterialOnly": false,
    "allowExtraction": false,
    "allowDisplay": false,
    "contentReviewed": false,
    "displayPages": []
  }
]
```

Each unique ID binds one file to the parent Student’s Book ISBN. Record the specific companion identifier in the evidence for separate editions, tracks or workbooks. Categories are `student-book`, `workbook`, `supplementary`, `transcript` (PDF) and `audio`. Review the whole asset for permitted extraction before affirming the three required assertions. The operator must verify evidence independently. No automated verifier can authorize the use.

Use direct HTTPS publisher URLs only with explicit download rights, `allowDownload` set to true and `acquire --online` or `rebuild --online`. Only www.cambridge.org and assets.cambridge.org are accepted without redirects, query strings, credentials or fragments. The tool never searches for files or follows review-page links. Each object is capped at 512 MiB, verified before cache placement and checked on reuse. Network errors and failed hashes stop the run. Review failures before retrying. Quarantine a corrupted cache object privately before reacquiring it.

```sh
uv run ielts-kb textbooks acquire
uv run ielts-kb textbooks inspect
uv run ielts-kb textbooks extract
uv run ielts-kb textbooks validate
```

[Review the extraction](textbook-ingestion.md) and update display permissions. The offline shortcut `uv run ielts-kb textbooks rebuild` acquires local files or uses cached hashes and stages incremental extraction. Run `validate` separately to re-extract independently before publication. Acquisition and extraction clear prior staging before processing. Only use staging after successful validation. These commands never publish.
