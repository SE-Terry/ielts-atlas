# IELTS Academic: official format and what the application simulates

Checked on 22 December 2026 against ielts.org. The code reads these numbers from one place,
`apps/api/src/exams/format.ts`. Check this page again before changing any of them.

| Section | Official format | Simulation in exam mode |
|---|---|---|
| Listening | 4 parts, 40 questions, about 30 minutes, played once. On a computer there are 2 minutes to check at the end instead of 10 minutes to transfer. | The recording once, with no pause, seek or replay, then 2 minutes. 3 extra minutes on the server clock cover starting playback and recovering a lost connection. |
| Academic Reading | 3 passages (2,150–2,750 words in all), 40 questions, 60 minutes including transfer | 3 passages, 40 questions, 60 minutes, no extra time |
| Academic Writing | 60 minutes. Task 1: at least 150 words, about 20 minutes. Task 2: at least 250 words, about 40 minutes. | One 60-minute clock for both tasks, free movement between them |
| Speaking | 11–14 minutes with an examiner. Part 1: 4–5 minutes. Part 2: 3–4 minutes with 1 minute to prepare. Part 3: 4–5 minutes. | Three recordings, one take each: up to 4 minutes, 1 minute to prepare plus up to 2 minutes, up to 4 minutes. No examiner and no follow-up questions. |

Total for the four sections: 2 hours 45 minutes.

## Where the simulation differs, on purpose

* **Speaking has no interactive examiner.** The learner sees prepared questions. Parts 1 and 3 stop
  at 4 minutes because the existing speech pipeline accepts recordings up to 4 minutes.
* **All four sections can be taken in one sitting**, with a break between sections if the learner
  wants one. In the official test Speaking may be on another day.
* **The interface is original.** It follows the working order of the computer-delivered test (split
  view, question bar, review flag, timer), not its artwork or wording.
* **The question paper is the source's own.** Older papers may use task types that are rarer today.

## Scores that IELTS publishes

Average raw marks out of 40, which "will vary slightly from test version to test version":

| Band | Listening | Academic Reading |
|---|---:|---:|
| 5 | 16 | 15 |
| 6 | 23 | 23 |
| 7 | 30 | 30 |
| 8 | 35 | 35 |

Writing Task 2 "contributes twice as much" as Task 1. The four criteria of each task count equally.
The overall band is the mean of the four sections, rounded to the nearest half band (.25 and .75 go up).

## Sources

* ielts.org/take-a-test/test-types/ielts-academic-test, and its Reading, Listening, Writing and Speaking format pages
* ielts.org/take-a-test/your-results/ielts-scoring-in-detail
* ielts.org/en-us/about-ielts/ielts-on-computer

The 2-minute check comes from search results for the test partners' pages. The IDP and British
Council pages themselves could not be opened, so this one number has weaker evidence than the rest.
