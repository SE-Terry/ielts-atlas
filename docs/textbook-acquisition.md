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

## Phase 6A.1 owner intake

Use the existing checkout and the private directory below. Place only legitimately obtained files authorized for local storage and technical validation under import/. Put them in a folder named for the volume when filenames are ambiguous. No renaming of individual tracks is needed. Use mindset-foundation, mindset-1, mindset-2, mindset-3, complete-4, complete-5 or complete-6. Keep teacher files and standalone keys out. Never overwrite a file in place. Copy a replacement to a new name because immutable originals, objects and serving references can share an inode.

```sh
cd /home/terry/Project/ielts-atlas-workbooks
export TEXTBOOK_ROOT=/mnt/data/ielts-atlas/textbooks
install -d -m 700 "$TEXTBOOK_ROOT/import" "$TEXTBOOK_ROOT/manifests"
uv run --offline ielts-kb textbooks discover
uv run --offline ielts-kb textbooks import
uv run --offline ielts-kb textbooks status
uv run --offline ielts-kb textbooks inventory
```

The import reads regular PDF, MP3, M4A, WAV, AAC, Ogg, FLAC and ZIP files, including subdirectories. An optional --book mindset-1 supplies a fallback for otherwise unresolved files in a single-volume batch. The operator checks manifests/intake.json for the original name, parent archive, hash, duplicates, technical results and provisional volume. Unknown, conflicting, invalid or unmapped files require human review. Reference ISBNs are suggestions. Confirm them against title pages and source evidence. The importer cannot determine a license from a filename.

The importer generates manifests/review-draft.json separately. It never replaces manifest.json or publishes. Copy only explicitly reviewed entries into the existing private manifest, preserving other grants. Fill reviewer, rightsEvidence and applicable flags. For personal storage with technical validation only, set rightsReviewed and studentMaterialOnly true, storageOnly true, allowExtraction false and leave display disabled. For searchable processing require allowExtraction. For family display additionally require allowDisplay, contentReviewed and exact approved physical displayPages or an audio mapping. Use volumeAudio true for an explicitly reviewed volume recording with no lesson mapping. No fabricated track numbers. A title or source containing teacher or key terms requires exclusion. Maintain application source permissions separately from local storage.

A previously approved direct HTTPS acquisition requires the expected SHA-256 and explicit download permission. Repeated runs reuse verified objects. Use the network flag only for independent grants that cover storage on this server. The preview check makes seven HEAD requests to public publisher URLs. It never requests the blocked bundles. Omit that command for offline runs.

```sh
uv run ielts-kb textbooks check
uv run ielts-kb textbooks acquire --online
uv run --offline ielts-kb textbooks rebuild
uv run --offline ielts-kb textbooks validate
uv run --offline ielts-kb textbooks inventory
node --env-file=.env.e2e --import tsx scripts/workbook-import.ts --dry-run --publish-reviewed
```

For local files omit --online. Inspect failures.json after errors. Valid downloads remain cached if another fails. Resolve or remove a failed entry from the active manifest before final validation. Publication is a full reconciliation and withdrawing absent entries is intentional. After approval only, repeat the final command without --dry-run in the isolated environment. Reload the catalogue. Never publish just because local validation succeeded. The current commercial manifest is empty.

Inventory uses ignored reports/phase6a.1-discovery.json for the dated, sanitized article probes and the optional preview-check file for new results. A fresh checkout without that evidence does not assert technical accessibility. No signed SharePoint parameters are stored. Review original network evidence separately if updating the source findings.

## Phase 6A.2 browser follow-up

The five links previously blocked on HEAD opened as folder listings with a Download control in anonymous Chromium. Ordinary GET returned 302 followed by 200 HTML. This supersedes any inference of expiry or mandatory authentication from HEAD. File acquisition rights remain unverified. See the [edition guide and single publisher enquiry](textbook-editions.md) before purchasing or importing. The 6A.1 inventory command retains its historical probe evidence. The separate 6A.2 reports contain the browser observations.

## Phase 6B private folder import

Use the integration checkout. CommercialResources is an ignored local link to the protected collection on the data disk. It is absent on fresh checkouts. Never copy the collection into a public directory, build context or Git. Retain the private manifests and object tree together in backups. Run as the library operator with FFmpeg, Poppler and libarchive available.

```bash
umask 077
T=/mnt/data/ielts-atlas/textbooks/integration
S="$PWD/CommercialResources"
uv run --offline ielts-kb textbooks import --root "$T" --source "$S" --dry-run >reports/folder-preview.json
uv run --offline ielts-kb textbooks import --root "$T" --source "$S"
uv run --offline ielts-kb textbooks rebuild --root "$T"
uv run --offline ielts-kb textbooks validate --root "$T"
```

Dry run inventories direct files. Actual intake validates and expands supported containers under limits, checkpoints progress and writes manifests/folder-intake.json. Preserve an earlier intake before changing source roots for historical path provenance. Do not edit files in the relocated tree. Its entries refer to the same private immutable objects. New external input gets copied by digest.

Review category, title pages, ISBN, edition, rights and duplicate conflicts before including any digest in private manifest.json. The intake alone grants no access. See config/textbook-editions.json for additional category-specific editions. The private reviewed list binds displayPages, reviewedScans, sections and linkedAudio to real physical PDF pages and track digests. Store permitted sparse-page text as ocr/<digest>.json with ocrHash covering exact bytes. Only use reviewed local text. Exclude keys, scripts, teacher resources and uncertain files. Keep audio without an edition match at volume level. Repeat rebuild and validate after review.

After verifying the isolated database, run the documented [integration procedure](phase6b-integration-handoff.md). Reviewed publication reconciles the whole commercial set. Back up the previous approved manifest before removing entries.
