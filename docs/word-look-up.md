# Word look-up

Select a word or a phrase of up to five words and Atlas shows its Vietnamese (Google Translate), a simple English
meaning (Simple English Wiktionary, else Open English WordNet) and a button that opens the word in Cambridge.
Word pages, the dictionary search and the back of a flashcard show the same without selecting. Design:
`docs/superpowers/specs/2026-12-25-word-lookup-design.md`. Privacy: `docs/ai-privacy.md`.

**Where it is off.** Mock exams, diagnostic tests and practice under test conditions. `<LookUp>`
(`apps/web/components/words/look-up.tsx`) wraps only the pages that have it, so a screen without it cannot look anything
up. The API refuses as well while a full mock exam is open.

## Set up

1. Load the dictionary. The file is `kaikki.org-dictionary-English.jsonl` of the Simple English extraction; it is not in Git.
   Loading again replaces the old copy in one go; a broken file leaves it in place.
   ```
   node --env-file=.env --import tsx scripts/import-simple-dictionary.ts <file.jsonl>
   ```
2. Switch on the Vietnamese in the server's `.env.ai` (see `.env.ai.example`) and restart the API. The key belongs to
   Google Cloud and is limited to the Cloud Translation API. Without it everything else works.
3. Fill the word list once. It keeps to the monthly limit and goes on where it stopped.
   ```
   node --env-file=.env --env-file=.env.ai --import tsx scripts/translate-word-list.ts --dry-run
   node --env-file=.env --env-file=.env.ai --import tsx scripts/translate-word-list.ts --tidied <list.tsv>
   ```
   `--tidied` writes down the entries that are patterns ("compared to/with sb/sth") as they were sent, for a person to read.

## Rules

- Google gets a text only if a dictionary or the word list has it, in the dictionary's spelling. Each text is asked once and kept for everybody.
- Limits: `TRANSLATE_DAILY_WORDS` new words a learner a day, `TRANSLATE_MONTHLY_CHARACTERS` in all. Google's free amount is 500,000 characters a month.
- Google wants its badge beside every translation, unchanged and linked, its notice on the site (Settings) and `lang="vi-x-mtfrom-en"` on the text.
- Cambridge is an ordinary link to its free search. None of its text, audio or marks may be copied into Atlas.

## Tests

`COMPANION_TESTS=apps/api/test/word- scripts/phase10a-test.sh` (server), `apps/web/test/words.test.ts`, and
`apps/web/e2e-phase10a/words.spec.ts` on the preview (`SIMPLE_DICTIONARY=<file.jsonl> scripts/phase10a-preview.sh db`).
None of them calls Google or Cambridge.
