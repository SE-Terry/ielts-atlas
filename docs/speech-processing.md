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
5. **Transcribe (worker).** For the local reviewer only, the worker sends the file to the
   loopback whisper.cpp server and stores the result in `speech_transcripts` (kind `machine`).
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
| Speed (measured 2026-12-17, CPU busy with indexing) | 30 s clip in 25 s; 120 s clip in 67 s |

It does not use the GPU (shared by llama-swap and Frigate) and is never exposed through Funnel
or Vercel. Config: `STT_ENABLED`, `STT_BASE_URL` (loopback only), `STT_MODEL`, `STT_TIMEOUT_MS`.

Why small.en rather than Open WebUI's Whisper base: base mishears non-native speech more often,
and a mishearing can be mistaken for the learner's grammar error. Small.en is the largest model
that stays faster than real time on this CPU.

## What each reviewer perceives

| | Google Gemini | Local model |
|---|---|---|
| Input | the recording itself (only with the learner's cloud consent) | machine transcript + measurements |
| Pronunciation | assessed | **never** — forced to "not assessed" in code (`validateSpeaking`) |
| Transcript quotes | — | kept only if found in the transcript |

The consolidated report prefers the reviewer who heard the audio for Pronunciation and Fluency,
otherwise shows the lower band with both values; it never averages and gives **no practice band**
unless all four criteria were assessed (`consolidateSpeaking`).

## Limitations shown to learners

- The transcript is machine-made and can mishear words; those are not the learner's mistakes.
- Pauses come from loudness only: noise hides pauses, quiet speech can count as a pause, and a
  pause is not necessarily hesitation.
- A single answer or one part is practice on a short sample, not the learner's Speaking band.
- No pronunciation claim is ever made from text alone.

## Operations

```bash
systemctl --user status atlas-stt
journalctl --user -u atlas-stt -n 50
curl -s -F file=@sample.wav -F response_format=json http://127.0.0.1:11437/v1/audio/transcriptions
```

Recordings are learner data: they are included in backups of `AI_STORAGE_PATH` and deleted with
the learner's account (`on delete cascade` plus file removal).
