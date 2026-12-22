import { createHash } from "node:crypto";
import type { SQL } from "drizzle-orm";
import { db, log, rows, sql } from "../database";
import { CRITERION_NAMES } from "./assessment/rubric";
import { type EmbeddingOptions, nearest } from "./embeddings";

/**
 * Knowledge retrieval for grounding AI feedback.
 *
 * Chunks are derived from the published catalogue and never replace it. A chunk's id is a
 * hash of its source, record, locator and content, so unchanged content keeps its id across
 * re-indexing (and keeps any embedding). Every chunk carries `local_only`, taken from
 * ai_source_policy: anything not explicitly cloud-eligible is local only.
 *
 * Retrieval is lexical for now (PostgreSQL full-text search with ranking, filters, quality
 * weighting and per-record diversity). The knowledge_embeddings table is ready for a
 * semantic layer once an embedding model is approved.
 */

export type ChunkKind =
  | "band_descriptor"
  | "key_criteria"
  | "scoring_guide"
  | "teaching_guide"
  | "examiner_script"
  | "phrase"
  | "dictionary_sense";

type Draft = {
  source: string;
  record: string;
  kind: ChunkKind;
  skill?: string | null;
  module?: string | null;
  task?: string | null;
  criteria?: string[];
  topic?: string | null;
  cefr?: string | null;
  locator: string;
  origin?: string | null;
  title: string;
  content: string;
  permission?: string | null;
  quality?: number;
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** PDF table text keeps column spacing; collapse long runs to a separator to save tokens. */
export function tidyPdfText(text: string) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/\s{3,}/g, " | ").trim())
    .filter((l, i, all) => l || all[i - 1])
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Split text into chunks of at most `max` characters on paragraph, then line boundaries. */
export function splitText(text: string, max = 2400): string[] {
  const out: string[] = [];
  let current = "";
  const push = () => {
    if (current.trim()) out.push(current.trim());
    current = "";
  };
  for (const para of text.split(/\n{2,}/)) {
    const pieces = para.length > max ? para.split("\n") : [para];
    for (const piece of pieces) {
      if (piece.length > max) {
        push();
        for (let i = 0; i < piece.length; i += max) out.push(piece.slice(i, i + max));
        continue;
      }
      if (current.length + piece.length + 2 > max) push();
      current += (current ? "\n\n" : "") + piece;
    }
  }
  push();
  return out;
}

const WRITING_TASK1 = ["task_achievement", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"];
const WRITING_TASK2 = ["task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"];
const SPEAKING = ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"];

/** Assessment documents: split by page markers; each page is labelled with the task it covers. */
function assessmentDrafts(row: { id: string; topic: string; body: string; origin: string | null; version: string | null; permission: string | null }): Draft[] {
  const skill = row.topic.startsWith("writing") ? "writing" : row.topic.startsWith("speaking") ? "speaking" : null;
  const kind: ChunkKind = row.topic.endsWith("band-descriptors")
    ? "band_descriptor"
    : row.topic.endsWith("key-assessment-criteria")
      ? "key_criteria"
      : row.topic === "scoring"
        ? "scoring_guide"
        : "teaching_guide";
  const pages = row.body.split(/(?=\bPage \d+\b)/);
  const drafts: Draft[] = [];
  pages.forEach((page, p) => {
    const text = tidyPdfText(page);
    if (!text) return;
    const task = skill === "writing" ? (/Task 2/.test(page) ? "task2" : /Task 1/.test(page) ? "task1" : null) : null;
    const criteria = skill === "speaking" ? SPEAKING : task === "task1" ? WRITING_TASK1 : task === "task2" ? WRITING_TASK2 : skill === "writing" ? [...new Set([...WRITING_TASK1, ...WRITING_TASK2])] : [];
    splitText(text).forEach((content, i) => {
      drafts.push({
        source: "ielts",
        record: row.id,
        kind,
        skill,
        task,
        criteria,
        locator: `section ${p + 1}${i ? `.${i + 1}` : ""}`,
        origin: row.origin,
        title: `${row.topic.replace(/-/g, " ")}${row.version ? ` (${row.version})` : ""}${task ? `, ${task.replace("task", "Task ")}` : ""}`,
        content,
        permission: row.permission,
        quality: kind === "band_descriptor" ? 1.5 : kind === "key_criteria" ? 1.3 : 1,
      });
    });
  });
  return drafts;
}

/** Clean descriptor chunks from the active registry versions (empty before the first import). */
async function registryDrafts(): Promise<Draft[]> {
  const exists = await rows<{ ok: boolean }>(sql`select to_regclass('rubric_descriptors') is not null ok`);
  if (!exists[0]?.ok) return [];
  const found = await rows<{ rubric_id: string; version: string; skill: string; task: string; criterion: string; band: number; paragraphs: { text: string }[]; page: number; spans_all_criteria: boolean }>(sql`
    select d.rubric_id, v.version, v.skill, d.task, d.criterion, d.band, d.paragraphs, d.page, d.spans_all_criteria
    from rubric_descriptors d join rubric_versions v on v.id = d.rubric_id where v.active order by 1, 4, 5, 6 desc`);
  const name = (c: string) => CRITERION_NAMES[c] ?? c;
  const out: Draft[] = [];
  const merged = new Set<string>();
  for (const d of found) {
    if (d.spans_all_criteria) {
      if (merged.has(`${d.rubric_id}${d.task}`)) continue;
      merged.add(`${d.rubric_id}${d.task}`);
    }
    const task = d.task === "speaking" ? null : d.task;
    const label = d.skill === "speaking" ? "Speaking" : `Writing ${d.task === "task1" ? "Task 1" : "Task 2"}`;
    out.push({
      source: "ielts",
      record: `${d.rubric_id}:${d.task}:${d.spans_all_criteria ? "all" : d.criterion}`,
      kind: "band_descriptor",
      skill: d.skill,
      task,
      criteria: d.spans_all_criteria ? (d.skill === "speaking" ? SPEAKING : task === "task1" ? WRITING_TASK1 : WRITING_TASK2) : [d.criterion],
      locator: `page ${d.page}, band ${d.band}`,
      origin: null,
      title: `Official ${label} band descriptor: ${d.spans_all_criteria ? "all criteria" : name(d.criterion)}, band ${d.band} (${d.version})`,
      content: d.paragraphs.map((p) => p.text).join("\n"),
      permission: null,
      quality: 1.5,
    });
  }
  return out;
}

/** Build the chunk set from the published catalogue. */
export async function draftChunks(): Promise<Draft[]> {
  const drafts: Draft[] = [];
  const assessment = await rows<{ id: string; topic: string; body: string; origin: string | null; version: string | null; permission: string | null }>(sql`
    select a.id, a.topic, a.body, d.origin, a.version, s.permission from assessment a
    join publication p on p.v = a.v
    left join documents d on d.v = a.v and d.asset = a.asset
    left join sources s on s.v = a.v and s.id = 'ielts'
    where a.body is not null`);
  // Band descriptor PDFs are tables whose plain text interleaves the columns: index the
  // reconstructed registry instead (one chunk per criterion and band), never the raw text.
  for (const row of assessment) if (!row.topic.endsWith("band-descriptors")) drafts.push(...assessmentDrafts(row));
  drafts.push(...(await registryDrafts()));

  // Examiner-marked scripts with machine-readable text: the answer, the published band and comments.
  const scripts = await rows<{ id: string; source: string; answer: string; comments: string | null; score: number | null; area: string | null; question: string | null; permission: string | null }>(sql`
    select s.id, s.source, s.answer, s.comments, s.score::float8 score, p.area, b.body question, src.permission
    from scripts s join publication pub on pub.v = s.v
    left join prompts p on p.v = s.v and p.id = s.question_id
    left join canonical b on b.v = p.v and b.id = p.canonical_id
    left join sources src on src.v = s.v and src.id = s.source
    where s.answer is not null`);
  const seen = new Set<string>();
  for (const s of scripts) {
    // The source has duplicate copies of some scripts; index each text once.
    const key = sha(s.answer.replace(/\s+/g, " ").trim());
    if (seen.has(key)) continue;
    seen.add(key);
    const task = s.area ? (/Task 1/.test(s.area) ? "task1" : "task2") : null;
    drafts.push({
      source: s.source,
      record: s.id,
      kind: "examiner_script",
      skill: "writing",
      module: s.area?.startsWith("General") ? "General Training" : s.area?.startsWith("Academic") ? "Academic" : null,
      task,
      criteria: task === "task1" ? WRITING_TASK1 : WRITING_TASK2,
      locator: "script",
      title: `Examiner-marked ${s.area ?? "Writing"} script${s.score != null ? `, published band ${s.score}` : ""}`,
      content: [s.question ? `Question: ${tidyPdfText(s.question)}` : null, `Candidate answer:\n${s.answer.trim()}`, s.comments ? `Examiner comments:\n${s.comments.trim()}` : null]
        .filter(Boolean)
        .join("\n\n"),
      permission: s.permission,
      quality: 1.4,
    });
  }

  // Bilingual Task 2 idea phrases (private Legacy MsG material: local only by policy).
  const phrases = await rows<{ id: string; topic: string | null; phrase: string; issue: string | null; meaning: string }>(sql`
    select ph.id, ph.topic, ph.phrase, ph.issue, ph.meaning from phrases ph join publication p on p.v = ph.v where ph.phrase is not null`);
  for (const ph of phrases)
    drafts.push({
      source: "legacy-msg",
      record: ph.id,
      kind: "phrase",
      skill: "writing",
      task: "task2",
      topic: ph.topic?.toLowerCase() ?? null,
      locator: "phrase",
      title: `Idea phrase${ph.topic ? `: ${ph.topic.toLowerCase()}` : ""}${ph.issue ? `, ${ph.issue.toLowerCase()}` : ""}`,
      content: `${ph.phrase}\nVietnamese: ${ph.meaning}`,
      quality: 0.8,
    });

  // Dictionary senses (Open English WordNet) for vocabulary explanations.
  const senses = await rows<{ id: string; source: string; definitions: string[]; examples: string[]; members: string[]; permission: string | null }>(sql`
    select s.id, s.source, s.definitions, s.examples, s.members, src.permission from senses s join publication p on p.v = s.v
    left join sources src on src.v = s.v and src.id = s.source`);
  for (const s of senses)
    drafts.push({
      source: s.source,
      record: s.id,
      kind: "dictionary_sense",
      skill: "vocabulary",
      locator: "sense",
      title: s.members.slice(0, 4).join(", "),
      content: [`Words: ${s.members.join(", ")}`, `Definition: ${s.definitions.join("; ")}`, s.examples.length ? `Examples: ${s.examples.slice(0, 3).join(" | ")}` : null]
        .filter(Boolean)
        .join("\n"),
      permission: s.permission,
      quality: 0.7,
    });
  return drafts;
}

/**
 * Re-index incrementally: insert new or changed chunks, refresh eligibility from the
 * policy, delete chunks no longer produced. Unchanged chunks are untouched.
 */
export async function reindex() {
  const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
  const policy = new Map(
    (await rows<{ source: string; cloud_eligible: boolean }>(sql`select source, cloud_eligible from ai_source_policy`)).map((r) => [r.source, r.cloud_eligible]),
  );
  const drafts = await draftChunks();
  const ids: string[] = [];
  let inserted = 0;
  await db.transaction(async (tx) => {
    for (let i = 0; i < drafts.length; i += 500) {
      const batch = drafts.slice(i, i + 500).map((d) => {
        const checksum = sha(d.content);
        const id = sha(`${d.source}\u0000${d.record}\u0000${d.locator}\u0000${checksum}`);
        ids.push(id);
        return { ...d, id, checksum, localOnly: !(policy.get(d.source) ?? false) };
      });
      const values = sql.join(
        batch.map(
          (d) =>
            sql`(${d.id},${v},${d.source},${d.record},${d.kind},${d.skill ?? null},${d.module ?? null},${d.task ?? null},${`{${(d.criteria ?? []).join(",")}}`}::text[],${d.topic ?? null},${d.cefr ?? null},${d.locator},${d.origin ?? null},${d.title},${d.content},${d.checksum},${d.permission ?? null},${d.localOnly},${d.quality ?? 1})`,
        ),
        sql`,`,
      );
      const r = await tx.execute(sql`
        insert into knowledge_chunks(id,v,source,record,kind,skill,module,task,criteria,topic,cefr,locator,origin,title,content,checksum,permission,local_only,quality)
        values ${values}
        on conflict(id) do update set v = excluded.v, local_only = excluded.local_only`);
      inserted += r.rowCount ?? 0;
    }
    await tx.execute(sql`create temp table keep(id text primary key) on commit drop`);
    for (let i = 0; i < ids.length; i += 2000)
      await tx.execute(sql`insert into keep values ${sql.join(ids.slice(i, i + 2000).map((id) => sql`(${id})`), sql`,`)} on conflict do nothing`);
    await tx.execute(sql`delete from knowledge_chunks k where not exists (select 1 from keep where keep.id = k.id)`);
  });
  const [stats] = await rows<{ total: number; local_only: number }>(sql`select count(*)::int total, count(*) filter (where local_only)::int local_only from knowledge_chunks`);
  return { drafted: drafts.length, upserted: inserted, ...stats };
}

export type SearchFilters = {
  kinds?: ChunkKind[];
  skill?: string;
  task?: string;
  module?: string;
  criteria?: string[];
  topic?: string;
  /** For a request that will be sent to an external provider: only cloud-eligible chunks. */
  external: boolean;
};

export type Hit = {
  id: string;
  source: string;
  record: string;
  kind: ChunkKind;
  title: string;
  locator: string;
  origin: string | null;
  content: string;
  checksum: string;
  localOnly: boolean;
  score: number;
};

/**
 * Ranked full-text search with filters, quality and criterion weighting, and diversity
 * (at most `perRecord` chunks from one record). External requests never see local-only chunks.
 */
let semantic: EmbeddingOptions | null = null;
/** Turn on search by meaning (call once at start-up with embeddingOptions(config)). */
export function useEmbeddings(options: EmbeddingOptions | null) {
  semantic = options;
}

/**
 * Hybrid search: keyword (full-text) and meaning (embeddings) results are merged by
 * reciprocal rank fusion, so neither score scale dominates. Without embeddings, or if the
 * embedding service is down, this is keyword search alone.
 */
export type SearchOptions = {
  /** Weights of the keyword and meaning rankings in the fusion (default 1 and 1). */
  weights?: { keyword: number; meaning: number };
  /** Meaning matches below this cosine similarity are ignored (default: none). */
  minSimilarity?: number;
  /** Source records never to return (e.g. a calibration script and its published score). */
  excludeRecords?: string[];
};

export async function search(query: string, filters: SearchFilters, limit = 6, perRecord = 2, options: SearchOptions = {}): Promise<Hit[]> {
  const excluded = new Set(options.excludeRecords ?? []);
  const keep = (h: { record: string }) => !excluded.has(h.record);
  if (!semantic || options.weights?.meaning === 0) return (await lexical(query, filters, limit + excluded.size * perRecord, perRecord)).filter(keep).slice(0, limit);
  const wide = Math.max(limit * 4, 20);
  const [allWords, rawMeaning] = await Promise.all([
    lexical(query, filters, wide, perRecord),
    nearest(semantic, query, filters, wide, perRecord).catch((e) => {
      log.warn({ event: "embedding-search-failed", reason: e instanceof Error ? e.message : String(e) });
      return null;
    }),
  ]);
  const words = allWords.filter(keep);
  if (!rawMeaning) return words.slice(0, limit);
  const meaning = rawMeaning.filter((m) => m.similarity >= (options.minSimilarity ?? -1));
  const w = options.weights ?? { keyword: 1, meaning: 1 };
  const K = 60;
  const fused = new Map<string, number>();
  for (const [i, h] of words.entries()) fused.set(h.id, (fused.get(h.id) ?? 0) + w.keyword / (K + i + 1));
  for (const [i, m] of meaning.entries()) fused.set(m.id, (fused.get(m.id) ?? 0) + w.meaning / (K + i + 1));
  const missing = meaning.map((m) => m.id).filter((id) => !words.some((h) => h.id === id));
  const extra = missing.length
    ? (
        await rows<Hit & { local_only: boolean }>(sql`
          select id, source, record, kind, title, locator, origin, content, checksum, local_only, 0::float8 score
          from knowledge_chunks where id = any(${`{${missing.join(",")}}`}::text[])`)
      ).map(({ local_only, ...h }) => ({ ...h, localOnly: local_only }))
    : [];
  const byId = new Map([...words, ...extra].map((h) => [h.id, h]));
  const perRec = new Map<string, number>();
  const out: Hit[] = [];
  for (const [id, score] of [...fused].sort((a, b) => b[1] - a[1])) {
    const h = byId.get(id);
    if (!h || (filters.external && h.localOnly) || !keep(h)) continue;
    const n = perRec.get(h.record) ?? 0;
    if (n >= perRecord) continue;
    perRec.set(h.record, n + 1);
    out.push({ ...h, score });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Retrieval profiles: each kind of request gets its own sources, filters and ranking.
 * The official rubric is not a profile: it comes from the registry (assessment/registry.ts).
 * Settings chosen from the evaluation in reports/phase5-retrieval-evaluation.md.
 */
export type Profile = "assessment_examples" | "assessment_feedback" | "vocabulary" | "general_tutor";
type ProfileScope = { skill?: string; task?: string; module?: string; criteria?: string[]; external: boolean; excludeRecords?: string[] };
export const PROFILES: Record<Profile, (scope: ProfileScope) => { filters: SearchFilters; perRecord: number; options: SearchOptions }> = {
  // Examiner-marked samples for the same skill and task; never the script being calibrated.
  assessment_examples: (s) => ({
    filters: { skill: s.skill, task: s.task, module: s.module, kinds: ["examiner_script"], external: s.external },
    perRecord: 1,
    options: { weights: { keyword: 1, meaning: 1 }, minSimilarity: 0.45, excludeRecords: s.excludeRecords },
  }),
  // Official guidance only (no phrase bank, no dictionary, and no descriptors: assessments
  // already carry the full rubric from the registry); meaning matches must be close.
  assessment_feedback: (s) => ({
    filters: { skill: s.skill, task: s.task, module: s.module, criteria: s.criteria, kinds: ["key_criteria", "scoring_guide", "teaching_guide"], external: s.external },
    perRecord: 2,
    options: { weights: { keyword: 1.5, meaning: 1 }, minSimilarity: 0.5, excludeRecords: s.excludeRecords },
  }),
  // Words by meaning: the embedding ranking leads.
  vocabulary: (s) => ({ filters: { kinds: ["dictionary_sense"], external: s.external }, perRecord: 1, options: { weights: { keyword: 1, meaning: 2 } } }),
  // Broad, one chunk per source record for diversity; phrases only for local requests.
  general_tutor: (s) => ({
    filters: { skill: s.skill, task: s.task, module: s.module, kinds: s.external ? ["band_descriptor", "key_criteria", "scoring_guide", "teaching_guide", "examiner_script", "dictionary_sense"] : undefined, external: s.external },
    perRecord: 1,
    options: { weights: { keyword: 1, meaning: 1 }, minSimilarity: 0.4, excludeRecords: s.excludeRecords },
  }),
};

export function searchProfile(profile: Profile, query: string, scope: ProfileScope, limit = 5) {
  const p = PROFILES[profile](scope);
  return search(query, p.filters, limit, p.perRecord, p.options);
}

async function lexical(query: string, filters: SearchFilters, limit: number, perRecord: number): Promise<Hit[]> {
  const where: SQL[] = [sql`true`];
  if (filters.external) where.push(sql`not local_only`);
  if (filters.kinds?.length) where.push(sql`kind = any(${`{${filters.kinds.join(",")}}`}::text[])`);
  if (filters.skill) where.push(sql`skill = ${filters.skill}`);
  if (filters.task) where.push(sql`(task = ${filters.task} or task is null)`);
  if (filters.module) where.push(sql`(module = ${filters.module} or module is null)`);
  // Unlinked scripts do not establish the module or task. Shared rubric evidence remains eligible.
  if (filters.module === "Academic" && filters.task)
    where.push(sql`(kind <> 'examiner_script' or (module = 'Academic' and task = ${filters.task}))`);
  if (filters.topic) where.push(sql`(topic = ${filters.topic} or topic is null)`);
  const criteria = `{${(filters.criteria ?? []).join(",")}}`;
  const found = await rows<Hit & { local_only: boolean }>(sql`
    -- Any query term may match (OR); ranking rewards chunks that match more of them.
    with q as (select nullif(replace(plainto_tsquery('english', ${query})::text, '&', '|'), '')::tsquery tq),
    ranked as (
      select k.*, ts_rank_cd(k.tsv, q.tq, 32) * k.quality * (1 + 0.25 * cardinality(array(select unnest(k.criteria) intersect select unnest(${criteria}::text[])))) score,
             row_number() over (partition by k.record order by ts_rank_cd(k.tsv, q.tq, 32) desc) per_record
      from knowledge_chunks k, q
      where k.tsv @@ q.tq and ${sql.join(where, sql` and `)}
    )
    select id, source, record, kind, title, locator, origin, content, checksum, local_only, score::float8 score
    from ranked where per_record <= ${perRecord} order by score desc limit ${limit}`);
  return found.map(({ local_only, ...h }) => ({ ...h, localOnly: local_only }));
}

/** The official criteria text for a task, always included in assessment context (not left to search). */
export async function rubricChunks(skill: "writing" | "speaking", task: string | null, external: boolean): Promise<Hit[]> {
  const found = await rows<Hit & { local_only: boolean }>(sql`
    select id, source, record, kind, title, locator, origin, content, checksum, local_only, 1::float8 score
    from knowledge_chunks
    where kind in ('band_descriptor','key_criteria') and skill = ${skill}
      and (${task}::text is null or task = ${task} or task is null)
      ${external ? sql`and not local_only` : sql``}
    order by kind, locator`);
  return found.map(({ local_only, ...h }) => ({ ...h, localOnly: local_only }));
}
