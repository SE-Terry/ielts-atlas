# Atlas guided courses, version 1

The four packages in `courses/` are original short practice courses. Their settings, examples, statistics and characters are fictional. They follow a language progression independent of commercial books. Band ranges and times are planning estimates. Completing a course does not establish an IELTS score.

| Course | Focus | Units | Minutes | Scored | Self-review |
| --- | --- | ---: | ---: | ---: | ---: |
| Foundation | Library routines and present simple agreement | 1 | 30 | 5 | 3 |
| Developing | Market changes and past simple forms | 1 | 40 | 5 | 3 |
| Intermediate | Educational evidence, digital services and sustainable transport | 3 | 180 | 18 | 9 |
| Advanced | Historical evidence and modal perfect forms | 1 | 65 | 5 | 3 |

## How to study

Read the teaching point and example, then attempt the task. Use the hint if you get stuck. In listening activities, make an initial prediction about the kind of answer needed. Listen once for meaning and again for detail. After submitting, compare your notes with the transcript and underline the phrase that rules out a competing answer.

Each unit moves from reading and listening through grammar and vocabulary to speaking and writing. The final lesson pairs a new question with a reflection. Return to your paragraph or recording and apply one change from the feedback. A self-review response has no automatic correctness judgement.

The Intermediate sequence introduces concessions in an education debate, the passive in a service description and real future conditions in a transport proposal. The final essay asks learners to discuss two perspectives and state their own. The shorter surrounding courses each cover one topic.

## Private content and audio

Treat course JSON and the editorial test fixtures as private server inputs. Never mount them as static web assets. The public course contract omits `answers` and `explanation`. Listening scripts are stored at the end of the private explanation after two newlines and the marker `Transcript: `. The reader demonstration has a separate script in the media utility.

With eSpeak NG and FFmpeg on PATH, run the following from the repository root.

```sh
python3 scripts/workbook-media.py
uv run pytest -q tests/test_curriculum.py
```

The utility renders six English practice clips and one reader demonstration into `/mnt/data/ielts-atlas/textbooks/original/`. Use `--output PATH` for a separate staging directory. It replaces each named file after encoding succeeds. Keep the directory private and use authenticated media routes. The voice is synthetic, with one British English voice at progressively higher rates. It offers limited accent and conversational practice. No speech recognition, model service or network request is involved in rendering.

For revisions, review keys against the actual text and audio, update the separate expectations in `tests/test_curriculum.py` and bump the course version. Use fresh filenames for changed scripts when previous versions remain active. Recheck public projections and scoring before import.
