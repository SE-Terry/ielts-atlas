import { createHash } from "node:crypto";
import type { SQL } from "drizzle-orm";
import { db, log, rows, sql } from "../database";
import { ACADEMIC_LANGUAGE_NOTES } from "./academic-language";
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
  | "dictionary_sense"
  | "reading_explanation"
  | "listening_explanation"
  | "textbook"
  | "writing_guidance"
  | "speaking_coaching"
  | "grammar_remediation"
  | "vocabulary_remediation"
  | "remediation_pattern";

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

  // Examiner-marked scripts & verified Academic examiner commentaries:
  // Provenance is derived strictly from linked prompts OR verified official Academic PDF filenames
  // (never invented; ambiguous unlinked scripts remain module=null and excluded from Academic retrieval).
  const scripts = await rows<{
    id: string;
    source: string;
    answer: string | null;
    comments: string | null;
    score: number | null;
    area: string | null;
    module: string | null;
    part: number | null;
    question: string | null;
    filename: string | null;
    page: number | null;
    permission: string | null;
  }>(sql`
    select s.id, s.source, s.answer, s.comments, s.score::float8 score, p.area, p.module, p.part,
           b.body question, d.filename, s.page, src.permission
    from scripts s join publication pub on pub.v = s.v
    left join prompts p on p.v = s.v and p.id = s.question_id
    left join canonical b on b.v = p.v and b.id = p.canonical_id
    left join documents d on d.v = s.v and d.asset = s.asset
    left join sources src on src.v = s.v and src.id = s.source
    where nullif(trim(coalesce(s.answer, '')), '') is not null
       or (p.module = 'Academic' and nullif(trim(coalesce(s.comments, '')), '') is not null)`);
  const seen = new Set<string>();
  for (const s of scripts) {
    const ansText = (s.answer ?? "").trim();
    const comText = (s.comments ?? "").trim();
    const dedupBasis = ansText || comText;
    if (!dedupBasis) continue;
    // The source has duplicate copies of some scripts; index each text once.
    const key = sha(dedupBasis.replace(/\s+/g, " ").trim());
    if (seen.has(key)) continue;
    seen.add(key);

    // Resolve module & task strictly from linked prompt or verified official Academic PDF filename
    let resolvedModule: string | null =
      s.module ?? (s.area?.startsWith("General") ? "General Training" : s.area?.startsWith("Academic") ? "Academic" : null);
    let task: string | null = s.part === 1 ? "task1" : s.part === 2 ? "task2" : s.area ? (/Task 1/.test(s.area) ? "task1" : "task2") : null;
    const fname = (s.filename ?? "").toLowerCase();
    if (!resolvedModule && fname.includes("academic_writing_task_1")) {
      resolvedModule = "Academic";
      task = "task1";
    } else if (!resolvedModule && fname.includes("ielts-academic-writing-example-responses-to-parts-1-and-2")) {
      resolvedModule = "Academic";
      // Verified PDF layout: p.2-3 are Task 1 (children's travel chart); p.4-5 are Task 2 essays
      if (s.page === 2 || s.page === 3) task = "task1";
      else if (s.page === 4 || s.page === 5) task = "task2";
    }
    const labelArea = s.area ?? (resolvedModule && task ? `${resolvedModule} Writing ${task === "task1" ? "Task 1" : "Task 2"}` : "Writing");
    drafts.push({
      source: s.source,
      record: s.id,
      kind: "examiner_script",
      skill: "writing",
      module: resolvedModule,
      task,
      criteria: task === "task1" ? WRITING_TASK1 : WRITING_TASK2,
      locator: ansText ? "script" : "examiner-commentary",
      title: `Examiner-marked ${labelArea} ${ansText ? "script" : "commentary"}${s.score != null ? `, published band ${s.score}` : ""}`,
      content: [
        s.question ? `Question: ${tidyPdfText(s.question)}` : null,
        ansText ? `Candidate answer:\n${ansText}` : "Provenance: Official IELTS examiner commentary (candidate script handwritten in source PDF).",
        comText ? `Examiner comments:\n${comText}` : null,
      ]
        .filter(Boolean)
        .join("\n\n"),
      permission: s.permission,
      quality: ansText ? 1.4 : 1.25,
    });
  }

  // Controlled post-submission Reading & Listening explanations + Textbook intelligence (local-only by policy).
  // Never exposes raw commercial text or active-exam answer keys to external cloud providers.
  const hasTextbookTables = await rows<{ ok: boolean }>(
    sql`select to_regclass('wb_textbook_units') is not null and to_regclass('wb_textbook_exercises') is not null ok`,
  );
  if (hasTextbookTables[0]?.ok) {
    const units = await rows<{
      unit_key: string;
      book_id: string;
      title: string;
      academic_classification: string;
      skills: string[];
      learning_objectives: string[];
      printed_start_page: number;
      printed_end_page: number;
    }>(sql`
      select unit_key, book_id, title, academic_classification, skills, learning_objectives,
             printed_start_page, printed_end_page
      from wb_textbook_units
      where validation_state in ('verified', 'extracted')
        and academic_classification <> 'general_training_specific'`);
    for (const u of units) {
      const seriesLabel = u.book_id.startsWith("mindset") ? "Mindset for IELTS" : "Complete IELTS";
      drafts.push({
        source: "commercial-textbook-intel",
        record: u.unit_key,
        kind: "textbook",
        skill: u.skills[0] ?? null,
        module: "Academic",
        topic: u.title,
        locator: `unit:pp.${u.printed_start_page}-${u.printed_end_page}`,
        title: `${seriesLabel} (${u.book_id}) · ${u.title}`,
        content: [
          `Volume: ${seriesLabel} (${u.book_id})`,
          `Unit: ${u.title} (printed pages ${u.printed_start_page}-${u.printed_end_page})`,
          `Academic relevance: ${u.academic_classification}`,
          `Skills covered: ${u.skills.join(", ") || "integrated academic skills"}`,
          u.learning_objectives.length ? `Learning objectives:\n- ${u.learning_objectives.join("\n- ")}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
        quality: 1.1,
      });
    }

    const exercises = await rows<{
      id: string;
      book_id: string;
      unit_key: string;
      title: string;
      skill: string;
      question_type: string;
      topic: string | null;
      cefr_level: string | null;
      learning_objective: string | null;
      answer_spec: { source?: string; items?: Record<string, { explanation?: string }> };
    }>(sql`
      select id, book_id, unit_key, title, skill, question_type, topic, cefr_level,
             learning_objective, answer_spec
      from wb_textbook_exercises
      where published = true and eligibility = 'eligible'
        and academic_relevance <> 'general_training_specific'`);
    for (const ex of exercises) {
      const explanations = Object.entries(ex.answer_spec?.items ?? {})
        .map(([k, val]) => (val?.explanation ? `Item ${k}: ${val.explanation}` : null))
        .filter((x): x is string => Boolean(x));
      if (ex.skill === "reading" && explanations.length) {
        drafts.push({
          source: "commercial-textbook-intel",
          record: ex.id,
          kind: "reading_explanation",
          skill: "reading",
          module: "Academic",
          topic: ex.topic,
          cefr: ex.cefr_level,
          locator: "post-submission-explanation",
          title: `Post-submission Reading explanation · ${ex.title} (${ex.question_type})`,
          content: [
            `Provenance: Atlas-authored post-submission rationale grounded in ${ex.answer_spec?.source ?? ex.book_id}.`,
            ex.learning_objective ? `Learning objective: ${ex.learning_objective}` : null,
            `Question type: ${ex.question_type} (headings, matching, TFNG/YNNG, paraphrase evidence).`,
            "Post-submission rationales (show only after learner submission):",
            ...explanations,
          ]
            .filter(Boolean)
            .join("\n"),
          quality: 1.15,
        });
      } else if (ex.skill === "listening" && explanations.length) {
        drafts.push({
          source: "commercial-textbook-intel",
          record: ex.id,
          kind: "listening_explanation",
          skill: "listening",
          module: "Academic",
          topic: ex.topic,
          cefr: ex.cefr_level,
          locator: "post-submission-explanation",
          title: `Post-submission Listening explanation · ${ex.title} (${ex.question_type})`,
          content: [
            `Provenance: Atlas-authored post-submission rationale grounded in ${ex.answer_spec?.source ?? ex.book_id}.`,
            ex.learning_objective ? `Learning objective: ${ex.learning_objective}` : null,
            `Question type: ${ex.question_type} (distractor recognition, self-correction, paraphrase & spelling precision).`,
            "Post-submission rationales (show only after learner submission):",
            ...explanations,
          ]
            .filter(Boolean)
            .join("\n"),
          quality: 1.15,
        });
      } else if (ex.learning_objective) {
        drafts.push({
          source: "commercial-textbook-intel",
          record: ex.id,
          kind: "textbook",
          skill: ex.skill,
          module: "Academic",
          topic: ex.topic,
          cefr: ex.cefr_level,
          locator: "exercise-guidance",
          title: `Textbook ${ex.skill} guidance · ${ex.title}`,
          content: [
            `Volume: ${ex.book_id} (${ex.unit_key})`,
            `Skill: ${ex.skill} · Topic: ${ex.topic ?? "Academic IELTS"}`,
            `Learning objective: ${ex.learning_objective}`,
          ].join("\n"),
          quality: 1.0,
        });
      }
    }
  }

  // Original Atlas post-submission Reading & Listening strategy guides (clearly tagged original Atlas provenance)
  drafts.push(
    {
      source: "atlas-academic",
      record: "atlas-reading-explanation-guide-v1",
      kind: "reading_explanation",
      skill: "reading",
      module: "Academic",
      topic: "Academic Reading explanations",
      locator: "post-submission-guide",
      title: "Atlas Academic Reading post-submission evidence guide (headings, TFNG, summary completion)",
      content:
        "Provenance: Original IELTS Atlas post-submission explanation guide. For Matching Headings questions, identify the central thesis of each paragraph rather than isolated matching keywords. For TRUE/FALSE/NOT GIVEN, FALSE requires direct contradiction in the passage whereas NOT GIVEN means the claim cannot be verified either way. Always link the correct answer to the exact paraphrased evidence sentence in the passage after submission.",
      quality: 1.2,
    },
    {
      source: "atlas-academic",
      record: "atlas-listening-explanation-guide-v1",
      kind: "listening_explanation",
      skill: "listening",
      module: "Academic",
      topic: "Academic Listening explanations",
      locator: "post-submission-guide",
      title: "Atlas Academic Listening post-submission evidence guide (distractors, signposting, spelling)",
      content:
        "Provenance: Original IELTS Atlas post-submission explanation guide. IELTS Listening frequently introduces a distractor followed by a speaker self-correction ('actually', 'wait, no', 'instead'). Verify word limits ('ONE WORD AND/OR A NUMBER'), plural endings, and exact transcript segment evidence only after permitted submission.",
      quality: 1.2,
    },
  );

  // Original Atlas notes on academic language: search guidance, never vocabulary cards.
  for (const n of ACADEMIC_LANGUAGE_NOTES)
    drafts.push({
      source: "atlas-academic",
      record: n.id,
      kind: "phrase",
      skill: n.skill,
      module: "Academic",
      task: n.task,
      criteria: n.criteria,
      topic: n.topic,
      cefr: n.cefr,
      locator: "language-note",
      origin: "atlas_original",
      title: n.title,
      content: n.content,
      quality: 0.9,
    });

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
    await tx.execute(sql`delete from knowledge_chunks k where k.locator not like 'p10c:%' and not exists (select 1 from keep where keep.id = k.id)`);
  });
  const [stats] = await rows<{ total: number; local_only: number }>(sql`select count(*)::int total, count(*) filter (where local_only)::int local_only from knowledge_chunks`);
  return { drafted: drafts.length, upserted: inserted, ...stats };
}

/** Bring the index in step with the published catalogue. Null when it already is; cheap to ask. */
export async function refreshIndex() {
  const [{ stale }] = await rows<{ stale: boolean }>(sql`
    select not exists(select 1 from knowledge_chunks k join publication p on p.v = k.v)
        or exists(select 1 from knowledge_chunks k join publication p on p.v <> k.v where k.locator not like 'p10c:%') stale`);
  return stale ? reindex() : null;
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
  /** Rows of the educational package (`p10c:`) this learner may use. Without it, none is found. */
  education?: ReadonlySet<string>;
  /** Only what the tutor may cite, so that its few places are not taken by rows it must drop afterwards. */
  tutor?: boolean;
};
/** Sources and kinds a tutor answer may use. The package has its own gate. */
export const tutorMayCite = (external: boolean) => sql`(k.locator like 'p10c:%' or (k.module is not null or k.kind <> 'examiner_script')
  and ((k.source in ('ielts','idp','cambridge','oewn','openstax') and k.kind in ('band_descriptor','key_criteria','teaching_guide','scoring_guide','dictionary_sense','examiner_script'))
    or (not ${external} and k.source in ('atlas-academic','commercial-textbook-intel') and k.kind in ('phrase','textbook','reading_explanation','listening_explanation'))))`;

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

// Apply the same live policy to cached semantic hits and keyword results.
// A revision keeps the texts of the version it was made from until the worker has followed it (refreshIndex):
// without them there would be no official criteria to mark with. Lesson notes stay with the import for good.
export function currentChunk(external: boolean) {
  return sql`k.v in (select x from publication pub join versions o on o.v=pub.v,
      unnest(array[pub.v,o.manifest#>>'{curated,origin}',o.manifest#>>'{curated,base}']) x)
    and not exists(select 1 from ai_holdout h where h.record=k.record)
    and (k.source<>'commercial-textbook-intel' or (
      exists(select 1 from wb_textbook_units u join wb_resources r on r.v=u.v and r.asset=u.asset and r.published where u.unit_key=k.record
        and u.validation_state in ('verified','extracted') and u.academic_classification<>'general_training_specific')
      or exists(select 1 from wb_textbook_exercises ex join wb_resources r on r.v=ex.v and r.asset=ex.asset and r.published where ex.id=k.record
        and ex.published and ex.eligibility='eligible' and ex.academic_relevance<>'general_training_specific')))
    ${
      external
        ? sql`and not k.local_only and k.source not in ('commercial-textbook-intel','legacy-msg')
      and exists(select 1 from ai_source_policy pol where pol.source=k.source and pol.cloud_eligible)`
        : sql``
    }`;
}

/** The package's own rows are found only by a caller that says which of them the learner may see. */
const packaged = (f: SearchFilters) => sql`(k.locator not like 'p10c:%' or ${JSON.stringify([...(f.education ?? [])])}::jsonb ? k.id)`;

export async function search(query: string, filters: SearchFilters, limit = 6, perRecord = 2, options: SearchOptions = {}): Promise<Hit[]> {
  const excluded = new Set(options.excludeRecords ?? []);
  const keep = (h: { record: string }) => !excluded.has(h.record);
  if (!semantic || options.weights?.meaning === 0) return (await lexical(query, filters, limit, perRecord, excluded)).filter(keep);
  const wide = Math.max(limit * 4, 20);
  const [allWords, rawMeaning] = await Promise.all([
    lexical(query, filters, wide, perRecord, excluded),
    nearest(semantic, query, { ...filters, exclude: excluded }, wide, perRecord).catch((e) => {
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
          from knowledge_chunks k where ${currentChunk(filters.external)} and ${packaged(filters)} ${filters.tutor ? sql`and ${tutorMayCite(filters.external)}` : sql``} and id = any(${`{${missing.join(",")}}`}::text[])`)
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
type ProfileScope = { skill?: string; task?: string; module?: string; criteria?: string[]; external: boolean; excludeRecords?: string[]; education?: ReadonlySet<string> };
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
  // Broad, one chunk per source record for diversity; local-only chunks (phrases, commercial
  // textbook/exam explanations, policy-gated Atlas originals) are automatically excluded when external=true.
  general_tutor: (s) => ({
    filters: {
      skill: s.skill,
      task: s.task,
      module: s.module,
      kinds: s.external
        ? ["band_descriptor", "key_criteria", "scoring_guide", "teaching_guide", "examiner_script", "dictionary_sense", "reading_explanation", "listening_explanation", "writing_guidance", "speaking_coaching", "grammar_remediation", "vocabulary_remediation", "remediation_pattern"]
        : undefined,
      external: s.external,
      education: s.education,
      tutor: true,
    },
    perRecord: 1,
    options: { weights: { keyword: 1, meaning: 1 }, minSimilarity: 0.4, excludeRecords: s.excludeRecords },
  }),
};

export function searchProfile(profile: Profile, query: string, scope: ProfileScope, limit = 5) {
  const p = PROFILES[profile](scope);
  return search(query, p.filters, limit, p.perRecord, p.options);
}

async function lexical(query: string, filters: SearchFilters, limit: number, perRecord: number, exclude: ReadonlySet<string> = new Set()): Promise<Hit[]> {
  const where: SQL[] = [currentChunk(filters.external), packaged(filters)];
  if (filters.external) where.push(sql`not local_only`);
  if (filters.tutor) where.push(tutorMayCite(filters.external));
  if (exclude.size) {
    const excludeMap = Object.fromEntries([...exclude].map((k) => [k, 1]));
    where.push(sql`not (${JSON.stringify(excludeMap)}::jsonb ? k.record)`);
  }
  if (filters.kinds?.length) where.push(sql`kind = any(${`{${filters.kinds.join(",")}}`}::text[])`);
  // Grammar and vocabulary lessons of the package serve every productive skill.
  if (filters.skill) where.push(sql`(skill = ${filters.skill} or k.locator like 'p10c:%' and skill in ('grammar','vocabulary'))`);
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
    from knowledge_chunks k
    where ${currentChunk(external)} and kind in ('band_descriptor','key_criteria') and skill = ${skill}
      and (${task}::text is null or task = ${task} or task is null)
      ${external ? sql`and not local_only` : sql``}
    order by kind, locator`);
  return found.map(({ local_only, ...h }) => ({ ...h, localOnly: local_only }));
}
