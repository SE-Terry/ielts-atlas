# Local backend design and delivery plan

1. Keep Python and SQLite as the acquisition and validation boundary. Add a Node 24 workspace and a private loopback PostgreSQL 17 instance.
2. Import validated JSONL under one PostgreSQL transaction and advisory lock. Permanent catalog identities support bookmarks. Versioned relational rows preserve historical sessions and keys. Change one publication pointer after validation.
3. Project safe catalog views through authenticated Nest routes. Use the same Zod contracts for validation and OpenAPI. Allow only approved asset types and page windows.
4. Persist learner state under Better Auth user IDs. Lock sessions and cards during mutations. Use deterministic scoring and FSRS with fuzz disabled. Keep productive skills unassessed.
5. Verify against an isolated database with real imports and HTTP sessions, then run compatibility and privacy checks.

## Installation

Use Bash at the repository root with Node 24, pnpm 10.34.10, Docker Compose, OpenSSL, curl, Python 3.12 with uv, and Poppler's `pdftoppm`. On Debian or Ubuntu the rendering package is `poppler-utils`. Keep this installation on the local machine. The private study license of each source still applies. Only provision people authorized to access the entire imported educational catalog.

The first block generates secrets only if the environment file is absent. For an existing environment, add missing names from `.env.example`. Keep the password consistent with the initialized Docker volume. Changing the variable alone cannot reset a PostgreSQL password.

```bash
pnpm install --frozen-lockfile
if [ ! -e .env ]; then
  (umask 077
   sed "s/replace_password/$(openssl rand -hex 20)/g;s/replace_secret/$(openssl rand -hex 32)/" .env.example > .env)
fi
docker compose up -d --wait postgres
pnpm db:migrate
uv run ielts-kb status
uv run ielts-kb validate
pnpm dataset:import --dry-run
pnpm dataset:import
pnpm dataset:verify
pnpm dev:api
```

The API listens at [127.0.0.1 port 3100](http://127.0.0.1:3100/api/v1/health). Learners use it through the web app (see [frontend](frontend.md) and [development](development.md)); requests with an `Origin` header must come from `ALLOWED_ORIGINS`. Open [Swagger](http://127.0.0.1:3100/docs) or [OpenAPI JSON](http://127.0.0.1:3100/docs-json). Health checks database reachability. Catalog requests require a published dataset. The built entry point runs with `pnpm build && pnpm start`. Use one server at a time. Stop Compose with `docker compose stop postgres` to retain the named volume.

| Variable | Purpose |
|---|---|
| POSTGRES_PASSWORD, DATABASE_URL | Local development database on loopback port 55437. The Compose owner can create temporary test databases. |
| AUTH_SECRET | Random private value of at least 32 characters for Better Auth. Keep stable across restarts. |
| AUTH_BASE_URL, API_PORT | Browser-visible origin of the web app (the API is reached through it, same origin) and the API's loopback listening port. An `https` origin gives `__Secure-` cookies. See [tailnet access](tailnet-access.md). |
| ALLOWED_ORIGINS | Comma-separated exact trusted origins for credentials: the tailnet origin plus the loopback web origins. |
| API_INTERNAL_URL | Where the Next.js server forwards `/api/v1` and `/api/auth` (default `http://127.0.0.1:3100`). Read at web build time. |
| ALLOW_SIGNUP | Defaults to false. Better Auth's own registration, which makes an account that is active at once: only for `pnpm user:create` and tests. |
| SIGNUP_REQUESTS | Defaults to true: anyone can ask for an account on the site, and the owner approves it in the portal. `false` closes the form; restart the API after a change. |
| DATASET_ROOT, ASSET_ROOT | Normally `data` and `data/attachments`. The sibling `reports` directory must belong to the same export. |

## Accounts and requests

From a second shell, provision an account once. The command reads a password of 10 to 128 characters from standard input. Keep the cookie jar private. To log in again, skip the provisioning line. A trusted operator with shell and database access controls provisioning, migrations and imports. These privileges are absent from the learner API.

```bash
api=http://127.0.0.1:3000   # the web app's loopback origin; it forwards /api to the API
email=learner@example.test
read -rs -p 'Local password ' password
printf '%s' "$password" | pnpm user:create "$email" Learner
jar=$(mktemp)
printf '%s' "$password" | python3 -c 'import json,sys; print(json.dumps(dict(email=sys.argv[1],password=sys.stdin.read())))' "$email" |
  curl -fsS -o /dev/null -c "$jar" -H "Origin: $api" -H 'Content-Type: application/json' --data-binary @- "$api/api/auth/sign-in/email"
unset password
curl -fsS -b "$jar" "$api/api/v1/me"
curl -fsS -b "$jar" "$api/api/v1/catalog/overview"
curl -fsS -b "$jar" "$api/api/v1/vocabulary?level=B2&prefix=ab"
question=$(curl -fsS -b "$jar" "$api/api/v1/writing/questions?ready=true&module=Academic&task=1&limit=1" |
  python3 -c 'import json,sys;print(json.load(sys.stdin)[0]["id"])')
session=$(curl -fsS -b "$jar" -H "Origin: $api" --json "{\"skill\":\"writing\",\"selection\":[{\"id\":\"$question\"}]}" "$api/api/v1/practice" |
  python3 -c 'import json,sys;print(json.load(sys.stdin)["id"])')
curl -fsS -b "$jar" "$api/api/v1/practice/$session"
curl -fsS -b "$jar" -H "Origin: $api" --json '{}' "$api/api/v1/practice/$session/abandon"
curl -fsS -b "$jar" -H "Origin: $api" --json '{}' "$api/api/auth/sign-out"
rm -f "$jar"
```

`POST /api/auth/sign-up/request` (`apps/api/src/sign-up.ts`) takes `name`, `email` and `password` and makes an account with the status `pending`. It gets no session until the owner approves it. The answer is `{"ok":true}` whether the address is new, waiting or has an account; a second request changes nothing. At most 50 requests can wait (then 429, `SIGN_UP_FULL`). Signing in with the right password of an account that waits gives 403 `ACCOUNT_PENDING`, of one that is disabled or archived 403 `ACCOUNT_INACTIVE`; a wrong password gives 401 in every case.

Better Auth owns the rest of `/api/auth`, including `POST /sign-up/email` with name, email and password when enabled, `POST /sign-in/email`, `GET /get-session`, `GET /list-sessions` and `POST /sign-out`. Swagger describes the versioned application. In a browser use credentials with requests. Swagger uses the browser session on that origin.

## API conventions

All paths below use `/api/v1`. Each JSON route declares Zod input and output contracts. The Nest controller builds its handlers and OpenAPI operations from those declarations. Shared schemas live in `packages/contracts` and have no Nest dependency. Output parsing strips private query columns. Lists are arrays. Request the next page with `offset` and `limit` (20 by default, 100 maximum). Stable ordering ends with an ID or distinct label. Application errors carry `status` and `error`. Provider errors follow Better Auth. A missing learner-owned entity returns 404 even when another learner owns that ID.

- Catalog overview reports the active manifest, distinct ready prompts, resolved matches, individual BlackTim questions including cue cards, and complete papers. Coverage reports canonical prompts and objective positions separately. Sources retain attribution and permission. Topics, modules, skills, question types and themes are discoverable.
- Writing and Speaking lists use source question IDs and retain canonical references. Search with `q`, `source`, `module`, `task`, `part`, `topic`, `visual`, `reported`, `theme`, `subtopic`, `type`, `ready`, `samples`, `feedback` and `sort=id|text` where applicable. The shared `part` response field holds the task or part number. The body includes source instructions. Use question detail to follow assessment IDs, visual page numbers and source links. Script pages carry examiner evidence, with null text where scans lack a reliable transcription. Assessment details contain document text. PDF creation dates do not establish publication dates.
- The Reading paper, passage and Listening exercise routes preserve numbered groups. Instructions, answer options and visuals remain in source layout or text. Use `asset` and approved page numbers on asset metadata. `GET /assets/{id}/content?page=N` renders approved PDF pages. Omit the page for approved whole files and audio. Single byte ranges allow seeking. Metadata for blocked files returns 404. A missing or changed asset requires operator restoration from verified storage.
- Vocabulary accepts prefix or full-text search, level, pos, topic, guideword, phrase, status, definition, pronunciation and example. Examples and definition availability refer to exact matches. Lexeme pronunciations are independent observations. Only a confirmed sense may be selected on a card. Other entries can use learner notes. Dictionary responses include attribution. Phrases and supplementary documents have separate routes.
- `PUT /me/preferences` replaces the learner preferences. Bookmarks take an ID from the catalog including topic or supplement IDs. Repeated adds are idempotent. Retired bookmarks retain their IDs with active set to false. Practice history supports a skill filter. Progress separates completed work, objective points, answered positions, elapsed time and self-reported review activity.

## Learning lifecycle

Start a session with `POST /practice`. Select one ready Writing row, one Reading paper or passage, one Listening exercise, or up to 20 Speaking selections. A Speaking selection can include a zero-based `index` into the row's questions. To practice a topic, select rows from the topic filter. Multiple selections are independent. The API preserves the original groups without inventing cue-card links. Optional `seconds` sets a server-enforced deadline. Expired sessions can be inspected and abandoned.

Retrieve the pinned content and draft with `GET /practice/{id}`. Replace an in-progress draft with `PUT /practice/{id}/draft`. Finalize with `POST /practice/{id}/submit` using the same payload. The server locks the parent row, saves the final response and completes the session atomically. Repeated finalization returns 409. Abandon with `POST /practice/{id}/abandon`. Only the final submission and latest draft are persisted, with finalization replacing the draft.

```json
{"kind":"written","responses":["<one learner response per selection>"]}
```

```json
{"kind":"objective","answers":{"<position-id>":{"kind":"choice","value":"B"}}}
```

Use IDs from the exercise groups. Submit at least one position. Blanks count against the maximum. Review by fetching the completed session. Version 2 (current) adds label equivalence for Boolean keys: `T`, `F` and `NG` match TRUE, FALSE and NOT GIVEN. Results keep the version they were scored with. Version 1 compares case and whitespace normalized strings against encoded alternatives and optional fragments. It recognizes letters, heading codes, matching, numeric strings, Boolean labels, exact completions and explicit unordered lists. Use one answer per numbered position for paired choices. Repeated choices cannot consume a key twice. A value with leading zeros or a currency symbol should be sent as text. The contracts reserve ordered arrays for future explicit ordered keys. Existing sequences use separate numbered positions. The scorer does not infer synonyms, word-limit exceptions or IELTS bands. Check new source formats against the parser before importing. Writing and Speaking remain unassessed. No audio submission, transcription or AI service is installed.

Add a card via `POST /vocabulary/{id}/learn` with optional notes and sense. Retrieve `/vocabulary/reviews/due` or `/vocabulary/reviews/collection`. Submit `{"grade":3,"expectedReviews":0}` to `POST /vocabulary/{id}/review` using the current state.reps value. Grades 1 through 4 mean Again, Hard, Good and Easy. FSRS runs with fuzz disabled. Reviews retain the previous and next states, grade, time and exact scheduler version. Reject stale submissions with 409. Suspend by posting to `/suspend` under the entry and resume with learn. Preserve old review rows across any future scheduler migration.

A word of the learner's own: `POST /vocabulary/own` with `{"word":"gig economy","meaning":"…"}`; `example` and `vietnamese` are optional. A word a dictionary knows needs no meaning, and one from the word list becomes its ordinary card. The answer is 422 when nobody knows the word and there is no meaning. `PUT` and `DELETE /vocabulary/own/{id}` change and delete it; deleting takes its reviews too. The card (`own-…`) is reviewed, paused and taken back with the routes above, and the lists of cards carry the word in `own`. One learner has at most 2,000.

## Storage and refresh

The Python pipeline retains SQLite, raw sources and JSONL. Use `uv run ielts-kb rebuild` for an offline rebuild of already acquired data, then validate. Acquisition via `uv run ielts-kb run --phase 2` is separate and may access the network. Never run it on API startup. Stop writers during export. Review changed source eligibility, answer formats and page boundaries before publication. The importer trusts the operator's local validated exports. It does not verify a publisher signature.

1. The operator runs migration, dry run, import and verification as above. Better Auth migrates its own PostgreSQL schema. The SQL files in `packages/database/migrations` run once in filename order. Append new migrations. Avoid editing applied migrations.
2. The importer reads the Phase 2 validation report, completed sources and normalized artifacts, checks schemas, position counts and content-addressed assets, and hashes files into a version manifest. Import failure details stay under ignored reports. The database writer uses a transaction-level advisory lock. New versions insert related tables in batches before switching the publication pointer. Dry runs roll back. Unchanged versions reuse existing rows. Historical snapshots consume additional space when files change.
3. Canonical records link source prompts to sources, documents, scripts and visual assets. Papers link sections, groups and answer positions. Entries link independent senses and lexemes. Permanent identities own bookmark targets. Selections pin an immutable version, so old work retains its key. Assets remain in the filesystem. Only approved assets in the current publication are served. Retiring an asset can therefore make an old session's media unavailable. Preserve previous raw assets and database backups privately. Source ID changes require an explicit mapping migration.
4. A user owns profiles, bookmarks, practices, submissions through practices, cards and review history. No catalog import deletes these tables. Future evaluation can use finalized submissions and their evaluation state without altering objective scoring.
5. Reports are local. Inspect `reports/phase3-dataset-import-report.json`, `reports/phase3-validation-report.json` and `reports/phase3-latency.json`. Run the following with Compose available. Vitest creates a uniquely named local database, imports real data, starts an ephemeral loopback API and drops only its own database.

```bash
uv run pytest -q
uv run ruff check
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

## Dependency choices

The workspace targets [Node 24 LTS](https://nodejs.org/en/about/previous-releases) and [pnpm 10](https://pnpm.io/installation). Nest and Swagger share major version 12. Express 5 uses a named wildcard and mounts [Better Auth's handler](https://www.better-auth.com/docs/integrations/express) ahead of the JSON parser. Better Auth uses its native PostgreSQL adapter. [Drizzle with node-postgres](https://orm.drizzle.team/docs/get-started-postgresql) shares that pool for parameterized application queries and transactions. [Zod JSON Schema](https://zod.dev/json-schema) feeds [Nest Swagger](https://docs.nestjs.com/openapi/introduction). TypeScript 5.9 and [Vitest 4](https://vitest.dev/guide/) retain the tested decorator and toolchain behavior. [TS-FSRS](https://open-spaced-repetition.github.io/ts-fsrs/) supplies the scheduling model. Exact package versions and transitive resolutions are in the root manifest and lockfile.
