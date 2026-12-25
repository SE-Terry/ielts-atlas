# Word look-up: simple English, Vietnamese and Cambridge

Date: 2026-12-25. Status: approved by the owner on 2026-12-25. Base: `main` at `bc9def4`.

## Why

The learners need Vietnamese. Atlas has only Open English WordNet, whose definitions are
written for linguists ("disinclined to become involved") and matched exactly to 1,345 of 12,277 vocabulary
entries. No vocabulary entry has a Vietnamese meaning. The owner wants Cambridge's English-English dictionary and
Google's Vietnamese translation to be there by default.

## What the owner decided

- Cambridge is wanted mainly for its **English-English** dictionary.
- Google gives the Vietnamese, shown **by default**.
- Approach 1 and 2 below together: a card with the Vietnamese, a simple English meaning and a Cambridge button.

## Goals

1. Any English word a learner can select in Atlas is one action away from a card with its Vietnamese, a plain
   English meaning and the Cambridge entry.
2. Word pages, dictionary search and flashcards show the Vietnamese and the plain meaning without any action.
3. Every line says where it comes from. Nothing is invented.

## Not goals

- Cambridge's text, audio or logo inside Atlas; copying or storing anything from its site.
- Translating sentences, passages, questions or a learner's writing.
- Replacing WordNet or the AI study notes. Changing how the tutor answers "what does X mean".
- Cambridge's English-Vietnamese dictionary (a link can be added later).

## It would be a failure if

- the card appeared in a mock exam, a diagnostic test or practice under test conditions;
- Google received a sentence, a learner's writing, a name or an account id;
- a missing key, a used-up allowance or Google being down stopped a page from working;
- a machine translation looked like a checked dictionary meaning.

## Approaches

| | What | Trade-off | |
|---|---|---|---|
| 1 | Card with Vietnamese and a button that opens Cambridge's page in a small window | The real entry, free, now. One more click; Cambridge's cookie notice and sometimes a bot check | **Chosen** |
| 2 | 1, plus a simple English meaning in the card | No click for the meaning. Not Cambridge's words; weak on phrases | **Chosen** |
| 3 | Cambridge's text inside Atlas under licence | Best reading. Price by quote, approval needed | Not now |
| - | Cambridge's page in a frame | Not possible: it sends `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self' *.cambridge.org` (tested 2026-12-25) | Ruled out |
| - | Cambridge's own `dblclick.js` | Needs jQuery and a mouse; no phones | Ruled out |

## What the learner sees

```
reluctant                               adjective
Tiếng Việt   miễn cưỡng        [Google Translate badge]
Meaning      If you are reluctant to do something,
             you do not want to do it.
             Simple English Wiktionary
[ Open in Cambridge ↗ ]     [ Open in Vocabulary ]
```

(The Vietnamese above is a sketch, not real output.)

**Opening the card**

Selecting is enough; there is no extra "Look up" press.

- Computer: double-click a word or select a phrase of up to five words, and the card opens.
- Phones: press and hold a word (the phone's own selection), and the card opens. A single tap would fight with links.
- Reading and Listening practice: the Vietnamese appears inside the existing Highlight and Note menu
  (`components/exam/highlight.tsx`), with the full card one press away.
- It opens only for words and phrases a dictionary or the word list knows. Selecting a longer passage does nothing.
- "Original layout" and the review after submitting have no Highlight menu, so the general card serves them.
- Keyboard: Vocabulary > Dictionary gives the same block for a typed word. The Highlight menu's Shift+arrows handler
  probably never fires (the block cannot take focus): check it, do not copy it. Escape closes the card, focus returns.
- On a phone the card is a sheet at the bottom of the screen.

**Without opening anything**

- Word page: Vietnamese and simple meaning come first, then the WordNet meanings as now, with a Cambridge button.
- Dictionary search: the same block above the WordNet results, once the typed text is a whole known word.
- Flashcards: only after **Show meaning**, never on the front.

**Where it does not work:** mock exams, diagnostic tests, practice under "Test conditions", text boxes the learner writes
in, and pages shown as images. For those pages the learner can type the word in Vocabulary > Dictionary.

**When something is missing**

| Case | Card shows |
|---|---|
| Not in the simple dictionary (most phrases) | WordNet's meaning if the word is there; else "No simple meaning found", with the rest |
| Google off, slow (over 3 s) or allowance used | "Vietnamese is not available right now", with the rest |
| An inflected form ("policies") | The meaning of "policy", and says so |
| A phrase no dictionary knows | "No Vietnamese for this phrase. Try one word.", with the Cambridge button |
| A full mock exam is open | Word pages, search and flashcards work as today; the new block says look-up is paused |

## How it is built

**Simple English dictionary.** Source: kaikki.org's extraction of Simple English Wiktionary (dump 2026-12-02):
54,544 headwords, 74,192 meanings, 59,744 inflected forms, CC BY-SA and GFDL. Measured on the Atlas word list: 96% of
5,746 single words, 8% of 2,947 phrases. It goes into its own two tables (headword and meanings; form and headword),
**outside the versioned catalogue**, so no catalogue import or publication is needed and a refresh replaces only these
tables, in one transaction. A script loads it from a file kept with Atlas's private data; the 42 MB file is not
committed. Pronunciation is not shown from this source: WordNet's stays.

**Vietnamese.** Google Cloud Translation, standard model, called by the API on the server. A result is stored once
per text and reused for everybody. Stored text is not tied to a learner.

- **Only known words are sent.** The server translates a text only if it is a headword or form in the simple dictionary,
  a WordNet word or an entry of the word list. Anything else, such as a line from a learner's essay or a name in a
  sentence, is never sent and never stored. A length limit alone would let "my friend Anna hates me" through.
- What is sent is the dictionary's own spelling, not the learner's selection.
- Settings, in the git-ignored server file like the other keys: on/off switch (default off), key, monthly character
  limit (default 400,000, under Google's free 500,000). The count is kept in the database and checked before each call.
- 200 new words per learner per day; words already stored do not count.
- The word list is filled once by a script: 8,693 words, about 97,000 characters. It can be stopped and resumed.
- 1,220 list entries are written as patterns ("compared to/with sb/sth"). The script sends a cleaned form (first
  alternative, "somebody" and "something" written out, no "etc.") and writes a list of these for a person to read.
- Google sees no context, so a word with several meanings gets one translation. The badge and the line "Automatic
  translation" make that clear.
- Shown with Google's badge (served by Atlas, linked to translate.google.com), its disclaimer in Settings and its
  machine-translation markup.

**Cambridge.** An ordinary link to `https://dictionary.cambridge.org/search/english/direct/?q=<word>`, the address its
own free search box uses. On a computer it opens a small separate window; on a phone a new tab. The window is reused
for the next word where the browser allows it; after Cambridge's bot check a second one may open. Atlas's `Referrer-Policy: same-origin` already keeps page addresses from Cambridge. The name is plain text.

**API.** One signed-in endpoint for the simple meaning and stored Vietnamese, and one that may call Google. The card
draws the first at once and fills the Vietnamese when it comes.

**Exams.** The API uses the tutor's existing rule (`apps/api/src/companion/guard.ts`): it refuses look-up while a full
mock (`tier='exam'`) is open, from "ready" through the breaks. Shorter timed sections and drills do not block the
account, so a forgotten drill cannot switch look-up off everywhere; look-up is only missing on their own screens.
Diagnostics run on the ordinary practice screen and the browser cannot tell them apart, so the practice response gets a
field for it. Diagnostics and "Test conditions" are switched off on screen only.

**The learner's switch** is stored apart from the existing preferences. That object is strict and part of `GET me`, so a
new key in it would lock learners out after a rollback, and an older open tab would erase it.

## Privacy

`docs/ai-privacy.md` and Settings get a short notice: looking up a word sends that word alone to Google, never the
sentence, the page or who asked. This is separate from the consent for essays and recordings, which stays as it is.
Settings gets a switch, "Show Vietnamese from Google Translate", on by default.

## What only the owner can do

- In Google Cloud: switch on the Cloud Translation API with billing, make a key limited to that API, and put it in the
  server's settings file. Until then everything except the Vietnamese works.

## Tests and release

- Tests use a stand-in for Google; none calls the real service or Cambridge.
- Must be covered: unknown text never reaches Google; limits; rollback with the switch stored; each row of the "missing" table; no card in exams (screen and
  API); flashcard front stays clean; keyboard and phone; existing Highlight and Note unchanged.
- Released by the usual Atlas steps: worktree branch, release tests, rehearsal, switch. The migration only adds
  tables, so the release before keeps working. The GitHub repository is public: pushing needs the owner's yes.

## Left to the builder

Table and route names, the card's exact look within `DESIGN.md`, window size.
