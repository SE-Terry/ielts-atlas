# Knowledge retrieval

How the assessment pipeline and tutor find reference material, and how cloud eligibility is
enforced.

## Index

`knowledge_chunks` is rebuilt incrementally from the published catalogue by `reindex()`
(`packages/ai/retrieval.ts`) whenever the publication version changes. Chunk ids are stable
hashes of source, record, locator and content, so unchanged chunks keep their ids and vectors.

| Kind | Count (2026-12-17) | Source |
|---|---|---|
| dictionary_sense | 22,123 | Open English WordNet (CC BY 4.0) |
| phrase | 245 | Legacy MsG phrase bank (**local only**) |
| teaching_guide / scoring_guide | 41 | IELTS partner guides |
| band_descriptor / key_criteria | 30 | official public band descriptors |
| examiner_script | 7 | examiner-marked sample answers (deduplicated) |

## Cloud eligibility

`ai_source_policy` is default-deny. A chunk whose source is not marked `cloud_eligible` gets
`local_only = true` and is filtered out of every search made for an external provider
(`filters.external`), in SQL for keyword search and in memory for vector search, and again
after fusion. Local-only today: the Legacy MsG material and the BlackTim vocabulary bands.

## Search

`search(query, filters, limit, perRecord)` is hybrid when embeddings are enabled:

1. **Keyword:** PostgreSQL full-text search (`english` config), any term may match (OR),
   ranked by `ts_rank_cd` × chunk quality × a boost for chunks tagged with the requested
   criteria.
2. **Meaning:** the query is embedded with bge-small-en-v1.5 (with bge's search-query prefix)
   and compared by cosine similarity against all chunk vectors held in memory (~22k × 384
   floats, ~35 MB), after the same filters.
3. **Fusion:** reciprocal rank fusion (k = 60) of both lists, then at most `perRecord` chunks
   per source record. Ranks, not raw scores, are combined, so neither scale dominates.

If the embedding service is unreachable the search logs `embedding-search-failed` and returns
keyword results alone. Assessment prompts always include the official criteria via
`rubricChunks()`, independent of search.

## Embedding service

| | |
|---|---|
| Model | bge-small-en-v1.5, GGUF f16 (67 MB), `/mnt/data/ielts-atlas/models` |
| Server | existing llama.cpp build, `llama-server --embedding --pooling cls`, CPU only (`CUDA_VISIBLE_DEVICES=` and `-ngl 0`) |
| Service | `deploy/systemd/atlas-embeddings.service` (user unit), `127.0.0.1:11436`, 2 threads, `Nice=10` |
| Storage | `knowledge_embeddings(chunk_id, model, model_version, vector real[])`; no pgvector on this host |
| Indexing | `indexEmbeddings()`: incremental, run by the worker at start-up in the background |

Not run through llama-swap, which loads one model at a time: swapping would unload the review
model (about 5 minutes to reload). Nothing is sent to Google, so local-only chunks and learner
text are covered without consent.

Config: `EMBEDDINGS_ENABLED`, `EMBEDDINGS_BASE_URL` (loopback only), `EMBEDDINGS_MODEL`.

## Evaluation

`scripts/ai-retrieval-eval.ts` compares keyword and hybrid search on paraphrased learner-style
queries, judged from metadata (criterion tags, expected headwords). Results:
`reports/phase5-retrieval-evaluation.md`.
