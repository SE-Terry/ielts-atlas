import { rows, sql } from "../database";
import type { AIConfig } from "./config";

/**
 * Local sentence embeddings (bge-small-en-v1.5 on a loopback llama-server, CPU only) for
 * search by meaning. Vectors live in knowledge_embeddings (no pgvector on this host); search
 * runs in memory over ~22k x 384 floats (~35 MB), filtered by the same metadata as the
 * keyword search. Nothing here leaves the machine, so local-only chunks are covered too.
 */

/** bge models expect this instruction before a search query (not before passages). */
const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";
/** bge-small has 512 positions; long PDF chunks are truncated for embedding only. */
const MAX_CHARS = 1200;

export type EmbeddingOptions = { baseUrl: string; model: string; timeoutMs: number };

export function embeddingOptions(config: AIConfig): EmbeddingOptions | null {
  return config.EMBEDDINGS_ENABLED ? { baseUrl: config.EMBEDDINGS_BASE_URL, model: config.EMBEDDINGS_MODEL, timeoutMs: 60_000 } : null;
}

function normalise(v: number[]) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return Float32Array.from(v, (x) => x / n);
}

export async function embed(options: EmbeddingOptions, texts: string[]): Promise<Float32Array[]> {
  const res = await fetch(`${options.baseUrl}/embeddings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: options.model, input: texts.map((t) => t.slice(0, MAX_CHARS)) }),
    signal: AbortSignal.timeout(options.timeoutMs),
  });
  if (!res.ok) throw new Error(`Embedding service returned HTTP ${res.status}`);
  const data = (await res.json()) as { data: { index: number; embedding: number[] }[] };
  return data.data.sort((a, b) => a.index - b.index).map((d) => normalise(d.embedding));
}

export const embedQuery = async (options: EmbeddingOptions, query: string) => (await embed(options, [QUERY_PREFIX + query]))[0];

/** Embed every chunk that has no vector for this model yet. Incremental and resumable. */
export async function indexEmbeddings(options: EmbeddingOptions, onProgress?: (done: number, total: number) => void) {
  const pending = await rows<{ id: string; title: string; content: string }>(sql`
    select k.id, k.title, k.content from knowledge_chunks k
    where not exists (select 1 from knowledge_embeddings e where e.chunk_id = k.id and e.model = ${options.model})
    order by k.id`);
  const batch = 32;
  for (let i = 0; i < pending.length; i += batch) {
    const part = pending.slice(i, i + batch);
    const vectors = await embed(options, part.map((p) => `${p.title}\n${p.content}`));
    const values = part.map((p, j) => sql`(${p.id}, ${options.model}, ${"bge-small-en-v1.5-f16"}, ${`{${Array.from(vectors[j], (x) => x.toFixed(6)).join(",")}}`}::real[])`);
    await rows(sql`insert into knowledge_embeddings(chunk_id, model, model_version, vector) values ${sql.join(values, sql`, `)}
      on conflict (chunk_id, model) do update set vector = excluded.vector, model_version = excluded.model_version, created = now()`);
    onProgress?.(Math.min(i + batch, pending.length), pending.length);
  }
  index = null; // reload on next search
  return pending.length;
}

type Entry = { id: string; record: string; kind: string; skill: string | null; task: string | null; module: string | null; topic: string | null; localOnly: boolean };
let index: { model: string; loaded: number; entries: Entry[]; vectors: Float32Array; dim: number } | null = null;

async function load(model: string) {
  if (index && index.model === model && Date.now() - index.loaded < 10 * 60_000) return index;
  const found = await rows<Entry & { local_only: boolean; vector: number[] }>(sql`
    select k.id, k.record, k.kind, k.skill, k.task, k.module, k.topic, k.local_only, e.vector
    from knowledge_embeddings e join knowledge_chunks k on k.id = e.chunk_id where e.model = ${model}`);
  const dim = found[0]?.vector.length ?? 0;
  const vectors = new Float32Array(found.length * dim);
  for (const [i, r] of found.entries()) vectors.set(r.vector, i * dim);
  index = { model, loaded: Date.now(), dim, vectors, entries: found.map(({ vector: _v, local_only, ...e }) => ({ ...e, localOnly: local_only })) };
  return index;
}

export type VectorFilters = { kinds?: string[]; skill?: string; task?: string; module?: string; topic?: string; external: boolean };

/** Chunk ids nearest in meaning to the query, after the same filters as keyword search. */
export async function nearest(options: EmbeddingOptions, query: string, filters: VectorFilters, limit: number, perRecord: number) {
  const idx = await load(options.model);
  if (!idx.entries.length) return [];
  const q = await embedQuery(options, query);
  const scored: { i: number; s: number }[] = [];
  idx.entries.forEach((e, i) => {
    if (filters.external && e.localOnly) return;
    if (filters.kinds?.length && !filters.kinds.includes(e.kind)) return;
    if (filters.skill && e.skill !== filters.skill) return;
    if (filters.task && e.task !== null && e.task !== filters.task) return;
    if (filters.module && e.module !== null && e.module !== filters.module) return;
    if (filters.topic && e.topic !== null && e.topic !== filters.topic) return;
    let s = 0;
    const off = i * idx.dim;
    for (let d = 0; d < idx.dim; d++) s += q[d] * idx.vectors[off + d];
    scored.push({ i, s });
  });
  scored.sort((a, b) => b.s - a.s);
  const perRec = new Map<string, number>();
  const out: { id: string; similarity: number }[] = [];
  for (const { i, s } of scored) {
    const e = idx.entries[i];
    const n = perRec.get(e.record) ?? 0;
    if (n >= perRecord) continue;
    perRec.set(e.record, n + 1);
    out.push({ id: e.id, similarity: s });
    if (out.length >= limit) break;
  }
  return out;
}
