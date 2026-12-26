# AI provider configuration

Secrets and AI settings live in `.env.ai` (git-ignored, mode 600), read by the API and the
worker only. `.env.ai.example` lists every key. Values are validated at start-up
(`packages/ai/config.ts`); errors never echo values.

| Setting | Value in use (2026-12-18) | Notes |
|---|---|---|
| `AI_ENABLED` | `false` | master switch for learner-facing AI |
| `GEMINI_ASSESSMENT_MODEL` / `GEMINI_RECONCILIATION_MODEL` | gemini-4-hydrogen | reviews and consolidation |
| `GEMINI_FAST_MODEL` | gemini-3.5-flash-lite | tutor, transcription, enrichment |
| `LOCAL_AI_MODEL` | qwen4-35b-a3b | llama-swap entry (Uncensored-AD IQ3_S) |
| `LOCAL_AI_EXTRA_BODY` | `{"chat_template_kwargs":{"enable_thinking":false}}` | thinking on doubled time and broke output limits |
| `LOCAL_AI_CONTEXT_TOKENS` | 65536 | must match `--ctx-size` in llama-swap |
| `LOCAL_AI_PROMPT_BUDGET_TOKENS` | 40000 | optional references are dropped above this |
| `LOCAL_AI_IMAGE_MODELS` | qwen4-35b-a3b-16k,qwen4-35b-a3b (2026-12-26) | models that are sent the picture of a Task 1 question; empty = text only |
| `STT_ENABLED`, `STT_BASE_URL` | true, 127.0.0.1:11437/v1 | whisper.cpp |
| `EMBEDDINGS_ENABLED`, `EMBEDDINGS_BASE_URL` | true, 127.0.0.1:11436/v1 | bge-small |
| `AI_DAILY_BUDGET_USD` / `AI_MONTHLY_BUDGET_USD` | 2 / 10 (since 2026-12-25) | Gemini spend caps; 10 is the monthly Google Cloud credit of Google AI Pro |

## llama-swap entry for `qwen4-35b-a3b` (changed 2026-12-18, owner's decision)

`--ctx-size 65536 --batch-size 1024 --ubatch-size 512 --n-cpu-moe 20` (was 8192 / 2048 / 2048 /
14). Backup: `/mnt/data/llama-swap/config.yaml.bak-ctx64k-20261218-155540`. llama-swap reads its
config only at start: `sudo systemctl restart llama-swap`. Measurements:
`reports/phase5-context-benchmark.md`.

## Picture reader of the local model (2026-12-26)

Since 2026-12-25 the service `strata-qwen` (Strata, `/mnt/data/strata/qwen4-atlas.json`) serves the model on the same
address. Its picture reader needs the argument `--vision`, the section `vision` and a file of 0.9 GB
(`mmproj-BF16.gguf`). It runs on the processor (`"gpu": false`), so the graphics memory stays as it was: about 1.2 GB
of memory and 39 seconds for a new picture; the same picture again costs nothing. `max_tokens` is 1,024 per picture;
`IMAGE_TOKENS` in `packages/ai/providers/openai-compatible.ts` keeps that much room in the prompt and must not be smaller.

Going back: empty `LOCAL_AI_IMAGE_MODELS` first and restart the worker, then put `qwen4-atlas.json.bak-vision-20261226`
back and restart `strata-qwen`. In the other order every Task 1 review of the local model fails, because it is sent a
picture it cannot read.

URLs for the local model, STT and embeddings must be loopback (enforced); learners can never
supply provider URLs.
