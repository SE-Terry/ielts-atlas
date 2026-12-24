# AI architecture

```
browser ──► Vercel front door ──► Tailscale Funnel :8443 ──► Next.js (127.0.0.1:3000) ──► NestJS API (127.0.0.1:3100)
                                                                                           │  (queues jobs, never calls models
                                                                                           │   for assessments; tutor answers in
                                                                                           │   the background)
PostgreSQL (127.0.0.1) ◄── assessment worker (no listener) ──► Google Gemini (Interactions API, consented jobs only)
                                   │
                                   ├──► llama-swap 127.0.0.1:11434 ──► qwen4-35b-a3b (64k ctx, thinking off)
                                   ├──► atlas-stt 127.0.0.1:11437 (whisper.cpp small.en, CPU)
                                   └──► atlas-embeddings 127.0.0.1:11436 (bge-small, CPU)
```

| Piece | Where | Notes |
|---|---|---|
| Providers (Gemini, local OpenAI-compatible, mock, scripted) | `packages/ai/providers/` | one interface; structured output via JSON Schema; local streams over node:http with connect / first-byte / idle / total deadlines |
| Budget and metering | `packages/ai/budget.ts`, `gateway.ts` | reserve before each paid call, settle after; daily and monthly caps |
| Queue, leases, recovery | `packages/ai/queue.ts`, `worker.ts`, `orchestrator.ts` | PostgreSQL `FOR UPDATE SKIP LOCKED`; per-provider concurrency (local = 1) |
| Official rubric | `packages/ai/assessment/registry.ts` (migration 006) | deterministic lookup, never search; see `reports/phase5-rubric-extraction.md` |
| Retrieval | `packages/ai/retrieval.ts`, `embeddings.ts` | profiles; keyword fallback; see `knowledge-retrieval.md` |
| Writing / Speaking assessment | `packages/ai/assessment/` | dual independent reviews, graded disagreement policy, consolidation |
| Speech | `packages/ai/speech.ts` | see `speech-processing.md` |
| Tutor | `packages/ai/tutor.ts`, `apps/api/src/tutor.ts` | one provider per message; async |
| Vocabulary enrichment | `packages/ai/enrichment.ts`, `scripts/ai-enrich-vocabulary.ts` | separate unverified layer |

Both reviewers are first-class: neither is a fallback for the other. When two were asked for,
a job is `completed` only when both reviews and consolidation succeed; with one it is `partially_completed` and
labelled as single-provider, never as consensus.
