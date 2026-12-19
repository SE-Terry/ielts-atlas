# Speech processing

How Speaking recordings are captured, stored, transcribed and measured, and what the
results can and cannot tell a learner.

## Flow

1. **Record (browser).** `components/ai/recorder.tsx` uses `MediaRecorder` (Opus in WebM where
   supported, otherwise MP4/Ogg). The learner listens back and can re-record. Nothing is
   uploaded until they press **Save recording**; a failed upload keeps the recording in memory
   for a retry. Limits: 90 s per Part 1/3 answer, 150 s for Part 2.
2. **Upload (API).** `POST /api/v1/recordings?session=&ordinal=` (`apps/api/src/recordings.ts`),
   registered before the JSON parser with its own raw-body limit (`AI_MAX_RECORDING_BYTES`,
   3 MB). Checks, in order: feature flag, origin, session, the learner owns an in-progress
   Speaking practice, file signature (WebM, Ogg, MP4, WAV, MP3; the browser's Content-Type is
   ignored), a daily count, then `ffprobe` must decode an audio stream of 2 s to 4 min.
3. **Store.** `AI_STORAGE_PATH/recordings/<owner>/<id>.<ext>`, directory mode 700, file mode
   600, outside any web root. The row in `speech_recordings` keeps size, duration, SHA-256 and
   an expiry (`AI_RECORDING_RETENTION_DAYS`, default 180). Identical re-uploads are deduplicated.
4. **Play / delete.** `GET /api/v1/recordings/:id` streams to the owner only (byte ranges,
   `no-store`); `DELETE` removes the row and the file. Another learner gets 404, never 403.
5. **Transcribe (worker, its own run).** Every Speaking job gets a `transcribe:stt` run (provider
   `stt`, one at a time on the CPU). It sends the file to the loopback whisper.cpp server and
   stores the verbatim result in `speech_transcripts` (kind `machine`): text, timestamped
   segments (segment resolution, not word level), engine and model, and `processing_ms`.
   Nothing is corrected: hesitations, repetitions and self-corrections stay as recognised.
   The Gemini audio review starts at the same time and does not wait for it; the local review
   is claimable only once transcription has finished (claim-time dependency in
   `packages/ai/queue.ts`), so the local GPU slot is not held during CPU transcription.
6. **Measure (worker).** `ffmpeg silencedetect` (−35 dB, ≥ 0.4 s) gives speaking time and
   pauses; the transcript gives word count, words per minute, hesitation sounds and immediate
   repetitions. Stored in `speech_measurements` with a version (`silence-35dB-0.4s/v1`).

## Speech recognition service

| | |
|---|---|
| Engine | whisper.cpp v1.9.6, built CPU-only (`-DGGML_CUDA=OFF`) under `/mnt/data/whisper.cpp` |
| Model | `ggml-small.en-q5_1.bin` (190 MB, English-only, quantised) in `/mnt/data/ielts-atlas/models` |
| Service | `deploy/systemd/atlas-stt.service` (user unit), `127.0.0.1:11437`, 4 threads, `Nice=10`, `CPUQuota=400%` |
| API | OpenAI-compatible path `/v1/audio/transcriptions`, `response_format=verbose_json` |
| Speed | 2026-12-17 (CPU busy with indexing): 30 s clip in 25 s; 120 s in 67 s. 2026-12-19: 19.5 s clip in 12.8 s (inside the worker); 91 s in 55.6 s; 110 s in 38.5 s |

It does not use the GPU (shared by llama-swap and Frigate) and is never exposed through Funnel
or Vercel. Config: `STT_ENABLED`, `STT_BASE_URL` (loopback only), `STT_MODEL`, `STT_TIMEOUT_MS`.

Why small.en rather than Open WebUI's Whisper base: base mishears non-native speech more often,
and a mishearing can be mistaken for the learner's grammar error. Small.en is the largest model
that stays faster than real time on this CPU.

## Who may send audio to Google (Phase 5.2)

A recording goes to Gemini only when **all** hold: the learner gave the recording-specific
consent (`audio_consent_version` = `audio-2026-12-19`, separate from the Writing consent, which
never implies it), the request did not ask to keep that recording local (`localOnly`), and the
server switch `GEMINI_AUDIO_ENABLED=true`. The API records the consent version on the job; the
worker checks it again before dispatch. Otherwise the job is local-only (`AI_SPEAKING_LOCAL_ENABLED`):
Whisper + local model, nothing (audio or transcript) leaves the machine.

## What each reviewer perceives

| | Google Gemini | Local model |
|---|---|---|
| Input | the recording itself, the question and the official Speaking descriptors (audio consent required) | timestamped machine transcript + measurements + descriptors |
| Pronunciation | assessed | **never**: band, observations and quotes for Pronunciation are removed in code (`validateSpeaking`); a band it tried to give is counted as `pronunciationClaimRejected` |
| Transcript quotes | not checked against the transcript (it heard the audio; the transcript may differ) | kept only if found in the transcript |

The rubric is the registry's 40 Speaking descriptors (4 criteria × bands 0–9), looked up
deterministically; the job records the registry id (`ielts-speaking-band-descriptors-2025-09`).

Consolidation (`consolidateSpeaking`, deterministic, no extra model call) prefers the reviewer who
heard the audio for Pronunciation and Fluency, otherwise shows the lower band with both values;
it never averages. Pronunciation from one audio-aware reviewer is labelled "no independent
confirmation"; with no audio-aware reviewer it stays **not assessed** and there is **no practice
band**. Suggestions found in the timestamped transcript get a time the learner can play from;
identical suggestions from both reviewers are shown once. `consensus` is `dual`,
`single_by_choice` (local-only requested) or `single_partial` (a reviewer failed).

## Limitations shown to learners

- The transcript is machine-made and can mishear words; those are not the learner's mistakes.
- Pauses come from loudness only: noise hides pauses, quiet speech can count as a pause, and a
  pause is not necessarily hesitation.
- A single answer or one part is practice on a short sample, not the learner's Speaking band.
- No pronunciation claim is ever made from text alone, and speech-recognition accuracy is never
  used as a pronunciation score.
- Every Speaking report shows: "This is an experimental AI-generated Speaking assessment intended
  to support your practice. Its band estimates have not yet been calibrated against
  examiner-marked Speaking recordings." Acquiring authorized examiner-marked Speaking recordings
  is a Phase 6 objective.

## Operations

```bash
systemctl --user status atlas-stt
journalctl --user -u atlas-stt -n 50
curl -s -F file=@sample.wav -F response_format=json http://127.0.0.1:11437/v1/audio/transcriptions
```

Recordings are learner data: they are included in backups of `AI_STORAGE_PATH` and deleted with
the learner's account (`on delete cascade` plus file removal).
