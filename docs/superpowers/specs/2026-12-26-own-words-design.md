# Add to my words

Date: 2026-12-26. Status: approved by the owner on 2026-12-26. Base: `main` at `0715ac5`.

## Why

A learner can only save words from the Atlas list (12,277 entries, 8,693 different words and phrases). Of 26 usual IELTS
words, 6 were in the list, 12 had a meaning in the look-up dictionaries but could not be saved ("mitigate",
"biodiversity"), and 8 were nowhere ("renewable energy", "work-life balance"). The search then said "No words match".

## What the owner decided

- An **Add to my words** button where a search finds nothing in the list, in the Dictionary, and on the look-up card.
- A word a dictionary knows: one press, meaning and Vietnamese are there.
- A word nobody knows: the learner writes the meaning. Nothing of it is sent to Google.
- Private to the learner, in the same review deck.

## How

| Way | Trade-off | |
|---|---|---|
| A table of own words, and an ordinary card for each | Scheduling, reviews, due counts, plan and progress work as they are | **Chosen** |
| Put the 125,000 dictionary words into the list | No levels or topics; the list becomes useless to browse; does not help with "gig economy" | No |
| A separate list with its own reviews | Two decks, everything twice | No |

- `own_words` (migration 180, works both ways) holds the word, and the learner's meaning, example and Vietnamese. Its id
  (`own-<uuid>`) is in `identities`, so `cards` and `reviews` need no change.
- A word that a dictionary knows is saved **without** its meaning. The page asks the look-up for it, as for any word: always
  current, with its credits, and with Google's mark. If the learner writes a meaning, it is shown first.
- A word of the Atlas list, added without a meaning of one's own, becomes the ordinary card of that entry.
- Only what a dictionary knows can reach Google, as before: the look-up decides, not this feature.
- The tutor and the reviewers never get own words. The staff portal shows only how many cards a learner has.
- My calls: at most 2,000 own words; 80 characters for a word, 500 for a meaning, 300 for an example, 200 for Vietnamese;
  a word can be changed and deleted; deleting it deletes its reviews too, and the page says so first; `Your deck` has a
  button to add a word without searching first.

## Not now

Lists or tags, sharing, import from a file, pictures or audio, and opening the look-up card for an own word in a text.
