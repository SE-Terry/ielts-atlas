# Word look-up

Select a word or a phrase of up to five words and Atlas shows its Vietnamese (Google Translate), a simple English
meaning (Simple English Wiktionary, else the full Open English WordNet) and a button that opens the word in Cambridge.
Word pages, the dictionary search and the back of a flashcard show the same without selecting. Design:
`docs/superpowers/specs/2026-12-25-word-lookup-design.md`. Privacy: `docs/ai-privacy.md`.

**Where it is off.** Mock exams, diagnostic tests and practice under test conditions. `<LookUp>`
(`apps/web/components/words/look-up.tsx`) wraps only the pages that have it, so a screen without it cannot look anything
up. The API refuses as well while a full mock exam is open.

## Set up

1. Load the two dictionaries; without the second, a word that is not in the first has no meaning. The first file is `kaikki.org-dictionary-English.jsonl` of the Simple English extraction; it is not in Git.
   Loading again replaces the old copy in one go; a broken file leaves it in place.
   ```
   node --env-file=.env --import tsx scripts/import-simple-dictionary.ts <file.jsonl>
   node --env-file=.env --import tsx scripts/import-wordnet.ts <english-wordnet-2026.xml.gz>
   ```
   The second is the file `data/sources.json` names; `data/raw/resources/oewn/manifest.json` says where it lies.
2. Switch on the Vietnamese in the server's `.env.ai` (see `.env.ai.example`) and restart the API. The key belongs to
   Google Cloud and is limited to the Cloud Translation API. Without it everything else works.
3. Fill the word list once. It keeps to the monthly limit and goes on where it stopped.
   ```
   node --env-file=.env --env-file=.env.ai --import tsx scripts/translate-word-list.ts --dry-run
   node --env-file=.env --env-file=.env.ai --import tsx scripts/translate-word-list.ts --tidied <list.tsv>
   ```
   `--tidied` writes down the entries that are patterns ("compared to/with sb/sth") as they were sent, for a person to read.

4. Load the corrections, if there are any: lines of `text <tab> Vietnamese` after a heading, all in one file. The file is
   the whole list and replaces the one before.
   ```
   node --env-file=.env --import tsx scripts/correct-vietnamese.ts <corrections.tsv>
   ```

## Rules

- Google translates a word without knowing its sense and is wrong for about one in twenty. Never edit `word_translations`: that
  text carries Google's mark. A correction goes to `word_corrections`, is shown instead, and says "Corrected by Atlas".
- A word the simple dictionary knows, even only as a form ("policies"), is explained by it alone. WordNet comes next: the word
  itself, its irregular forms, and for an adverb also the adjective it is made from. Last, a regular ending is taken off
  (`endings` in `apps/api/src/words/text.ts`), and only a word with the right part of speech counts.
- Google gets a text only if a dictionary or the word list has it, in the dictionary's spelling. Each text is asked once and kept for everybody.
- Limits: `TRANSLATE_DAILY_WORDS` new words a learner a day, `TRANSLATE_MONTHLY_CHARACTERS` in all. Google's free amount is 500,000 characters a month.
- Google wants its badge beside every translation, unchanged and linked, its notice on the site (Settings) and `lang="vi-x-mtfrom-en"` on the text.
- Cambridge is an ordinary link to its free search. None of its text, audio or marks may be copied into Atlas.

## Words of the learner's own

**Add to my words** (`apps/web/components/words/own.tsx`) is on the look-up card, in the Dictionary, and in the Vocabulary
search when the list does not have the word; **Your deck** has a form without a search. A word a dictionary knows takes one
press: the page asks the look-up for its meaning each time, so the credits and Google's mark stay right. For any other word
the learner writes the meaning. That word and everything else they write stay on this server: the look-up does not know the
word, so it never asks Google, and neither the tutor nor a reviewer is given it. Design: `docs/superpowers/specs/2026-12-26-own-words-design.md`.

## Tests

`COMPANION_TESTS=apps/api/test/word- scripts/phase10a-test.sh` (server), `apps/web/test/words.test.ts`, and
`apps/web/e2e-phase10a/words.spec.ts` and `own-words.spec.ts` on the preview (`SIMPLE_DICTIONARY=<file.jsonl> scripts/phase10a-preview.sh db`).
None of them calls Google or Cambridge.
