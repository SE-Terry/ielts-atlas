# AI features and who has them

IELTS Atlas is a private application for one family. **Every active learner has every feature on this page**, a new account from its first sign-in. There is no list of accounts to maintain.
Production runs `f22c944` (release of 2026-12-23).

## The rule

A feature is available when all of these hold. The server checks them; the pages only show the result.

1. The account is active and signed in. Suspending an account ends its sessions; restoring it gives everything back.
2. The feature is switched on for the server (see [the switches](ai-activation.md)).
3. For anything sent to Google Gemini: this learner has agreed to it. Without agreement the model on this server does the work, where it can.
4. The source may be used in that way. Private and commercial material is read only on this server.
5. Budget is left: USD 2 a day and USD 10 a month for the whole application, 6 assessments and 60 tutor questions a day for each learner.
6. No strict exam is running. During one the tutor, coaching and the examiner are closed.

**When a Gemini limit is reached** (USD 2 a day or USD 10 a month, shared by everybody), Atlas says until when Gemini is
not available, in the learner's own time, and goes on with the model on this server (Qwen). Days and months are counted in
UTC, so a day starts again at 07:00 in Vietnam. An assessment is made by Qwen alone; "Retry unfinished reviews" in its
report adds Gemini's review once it is back. Tutor questions go to Qwen, and a conversation it has answered stays with it.
The notice is on the feedback request, the report, the tutor, the exam page and Settings. It appears when less than
USD 0.10 is left, the most one assessment may cost, so that none stops halfway.

The owner has the same learning features and limits as everybody else. Only the owner can enter the portal, and the portal shows no conversations.

## What each feature does

| Feature | Where | Model | Goes to Google? |
|---|---|---|---|
| Writing assessment, Task 1 and 2 | after submitting an answer; exam results | Gemini and Qwen separately, then a comparison | the answer, after agreement |
| Speaking assessment | after recording an answer; exam results | Whisper writes the text here; Gemini hears the recording, Qwen reads the text | the recording, after a separate agreement |
| Tutor | You, Tutor; "Explain" and "Ask about" links beside results, reports, words, textbook pages, Workbook activities, the study plan | one model for each question: Gemini or Qwen | ordinary questions, after agreement; private material never |
| Practice examiner, Parts 1 to 3 | Speaking, Practise with an examiner | none for asking questions; the browser's own voice reads them aloud | no |
| Guided Speaking | the same page, Guided practice | none for the help; feedback is a Speaking assessment | as for Speaking assessment |
| Next step, weekly review, lessons after a mock test | start page, Study plan, exam results | none: rules over the learner's own results | no |
| Descriptions of Atlas maps and processes | used inside a Task 1 assessment | Qwen only | no |
| Search in study material | behind the tutor and the assessments | embeddings on this server | only passages that may be shared, with the question |

A change to the study plan is a suggestion until the learner accepts it. A weakness is called recurring only when it was seen in more than one session.

## State of each feature

Implemented, deployed, switched on and allowed for every active learner, unless the last table says otherwise. "Real models" means a few runs before the release, not a measured quality.

| Feature | Tested with scripted models | Run with real models | Still unknown |
|---|---|---|---|
| Writing assessment | yes | yes | bands are not calibrated against examiners |
| Speaking assessment | yes | yes, short parts | recording on an iPhone |
| Tutor, Gemini and Qwen | yes | yes | how learners get on with it |
| Practice examiner and guided Speaking | yes, in the browser | the feedback, yes | voices differ between devices |
| Next step, weekly review | yes | no model involved | whether the advice helps |
| Map and process descriptions (43) | yes | yes, a few | – |
| Task 1 pictures Atlas drew (1,057) | both reviewers (`AI_ATLAS_VISUAL_CLOUD_ENABLED`, `LOCAL_AI_IMAGE_MODELS`) | yes | how well a model reads a crowded chart |
| Task 1 pictures from private material (15) | the reviewer on this server only | yes | the same |

## Off, and why

| | State | Reason |
|---|---|---|
| AI notes on vocabulary (`AI_VOCABULARY_ENRICHMENT_ENABLED`) | off | there are no stored notes to show, and writing thousands of them is a separate decision. Asking the tutor about a word works |
| Chart data for Task 1 as text (1,005) | stored, withheld | each source needs its own approval; the pictures are read instead |
| Nine disputed charts | quarantined | cannot be approved |
| Strict exams | closed | no exam paper has been approved; practice exams are open |

## How long it takes

| | |
|---|---|
| Tutor, Gemini | 4 to 11 seconds; the whole answer appears at once |
| Tutor on this server | about 3 minutes, 12 if the model has to be loaded, 15 behind an assessment |
| Assessment | 13 to 17 minutes; two at once 23 to 28 |

## Limits to keep in mind

Every band is an unofficial estimate and no replacement for an examiner. Two models agreeing is not proof. If one reviewer is missing, the report says so. A transcript cannot show pronunciation; only the review
that heard the recording speaks about it. When the budget is used up, Gemini's part is left out and the report says that too.
