# Phase 6D: Import Centre

The Import Centre lets the owner upload textbooks and recordings from any tailnet browser straight to the server. It then runs the existing textbook intake (`ielts-kb textbooks import`) on them. **It never publishes.** Publication stays a separate, deliberate step on the Textbooks screen.

## Flow

| Step | Status | What happens |
|---|---|---|
| Create | `uploading` | `POST /imports` makes a private staging folder (`ADMIN_STAGING_ROOT/<id>/files`, mode 0700). |
| Upload | `uploading` | `PUT /imports/:id/files/:name?offset=` with `X-Upload-Length`. Bodies stream to disk in 16 MB chunks (64 MB server maximum). A 409 returns the bytes already received, so an interrupted upload resumes by choosing the same file again. Names are flattened by `safeName()`, extensions are allow-listed, and the 12 GB per-import cap and 20 GB free-space reserve are checked. |
| Check | `waiting` → `validating` | `POST /imports/:id/inspect` queues the intake in dry-run mode. One intake runs at a time, at nice 10, with a 3-hour timeout and a minimal environment. A job left running by a restart goes back to `waiting`. |
| Review | `reviewing` | The result lists each file, including files inside archives: checksum, detected kind, textbook and confidence, validation, duplicates, whether it is already in the library, and any review notes. The owner can assign a textbook or exclude top-level files (`POST /imports/:id/review`). |
| Store | `storing` → `completed` / `partially_completed` | The intake runs for real: verified originals are copied into `TEXTBOOK_ROOT/objects` by checksum (never twice), and excluded files are set aside first. |
| Cancel, clean up | `cancelled` | Stops a running intake. `DELETE /imports/:id/staging` removes staged copies. Both ask for confirmation. |

## What the intake guarantees (from `textbook_folder.py`)

- Archives (ZIP, RAR, 7z, tar) are read with depth and size budgets. Symlinks and path escapes are refused, and extracted files are never executed.
- A broken archive is reported as not validated. It does not stop the other files.
- The intake records the textbook it detects and how confident it is. **The hint chosen when creating an import is only a hint.** A file is never assigned to the wrong edition automatically; the owner's review decision is recorded separately.

## Handoff note

Registering stored files as `wb_resources` rows is still Codex's `scripts/workbook-import.ts --publish-reviewed`. That script also rewrites `wb_books.metadata` from `config/textbooks.json`, which would overwrite edits made in the portal. See `phase6d-integration-handoff.md`.

## Configuration

- `ADMIN_STAGING_ROOT`, `TEXTBOOK_ROOT`, `ADMIN_UPLOAD_MAX_GB` and `ADMIN_UPLOAD_RESERVE_GB`.
- Optionally `ADMIN_INTAKE_PYTHON`. This runs `ielts_kb.acquisition.textbooks` with the given interpreter and the checkout's `src/`. Without it, the default is `uv run --offline ielts-kb textbooks …`.
- The admin web raises Next's proxy body cap to 32 MB (`experimental.proxyClientMaxBodySize`) so 16 MB chunks pass through intact. This was verified with `next dev` and `next start`.
