# Private textbook ingestion

The [acquisition CLI](textbook-acquisition.md) deduplicates bytes in `objects/<sha256>` and keeps separate review records under `extracted/<id>.json`. Use `uv run ielts-kb textbooks validate` immediately before importing. Validation recomputes metadata, page extraction and expected staging from the current manifest, then compares stored JSON. Rebuild after changes to tools, files, mappings or rights. Never expose staging or cached files over a public route.

## Page review

PDFs must be unencrypted and contain 1–1500 pages. Poppler preserves flow order and reports coordinates in points from the upper left. Each physical page starts at index 1. Blocks have stable within-extraction IDs, text, a bounding box ordered left, top, right, bottom, and a heuristic kind and column. Check headings, spanning paragraphs, mixed reading order, charts, numbering, scripts and answer boundaries against the source. The midpoint heuristic only estimates one or two columns. Text extraction cannot recover all graphics or reliably detect solutions.

Pages with fewer than 40 text characters require manual OCR review and are excluded from display. No automatic OCR or cloud transfer occurs. When the grant permits, create a searchable derivative locally, check it against the original, and review it as a new hash. A detected restricted block also blocks the page. Set `displayPages` to the exact approved physical page numbers only after visual review. Never send a full source PDF to expose a page subset.

## Track review

Provide a single audio stream in MP3, WAV, MP4 audio, Ogg or FLAC. ffprobe checks stream type, duration, codec metadata, sample rate and channel count. Listen for corruption and compare the printed unit and track reference manually. Provide `unit` and `track` as strings. Duplicate book, unit and track combinations fail. Include optional `transcript` text only with separate `transcriptApproved` permission and content review. Unmapped tracks stay private.

## Display decision

Both `allowDisplay` and `contentReviewed` must be true, with an approved page list or complete track mapping. The private `staging.json` array includes provenance, absolute paths, type, byte length, SHA-256, eligibility and review state. Reject rows unless `eligible` is true and `reviewRequired` is false. Use only approved pages or approved tracks. Other pages remain private even if the record is eligible. The staging step neither grants access nor writes application records. Keep learner publication and revocation separate from this offline workflow.

## Family storage and validation

The owner importer validates identity hints separately from file structure. PDF checks include the signature, EOF, strict pypdf open, encryption rejection, page count and page dimensions. This cannot guarantee textbook completeness or accurate edition attribution. FFprobe reads codec and duration, then FFmpeg decodes the audio locally with an error stop. Raw AAC is also accepted. The archive path validates names, entry count, total expansion, compression ratio, encryption, symlinks and CRC before extracting audio into hash-named objects. No archive path is used as an output path. The archive remains available privately. A missing or corrupt track stays in the intake report. Only individual approved tracks can be displayed.

Transfers retain .part data on interruption and validate Content-Range before appending. An ignored range restarts the file. Up to three attempts cover transport errors and selected gateway failures. Authentication errors, forbidden responses and rate limits do not trigger immediate retries. A bad digest never enters serving storage. The active publisher check uses only reviewed direct paths.

Use one local filesystem under TEXTBOOK_ROOT. Under import/ and objects/ a file can have multiple hard links. Original Atlas assets under original/ and all eligible objects use hash-named links under attachments/. Keep originals immutable and write replacements atomically. A later change to a linked inode fails delivery checksum validation. Additional duplicate files already supplied by an owner remain untouched. Duplicate extraction and per-learner storage are avoided. Backups must preserve hard links. After publication the API needs read access to TEXTBOOK_ROOT. Exam content still uses ASSET_ROOT. Resource paths and complete commercial files are never served through static directories.

Volume-level audio requires explicit volumeAudio when there is no known unit and track. One selected track loads in the existing player. Review an alternate edition separately before enabling pages, transcripts or lesson mappings. The family reader uses private, no-store responses. Removal from a private manifest requires reconciliation or immediate database withdrawal before it takes effect for signed-in learners.
