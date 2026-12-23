import type { ContextCard, ContextRef, EvidenceMethod } from "../../../../packages/contracts";
import { rows, sql } from "../../../../packages/database";
import { activities, type Package } from "../course-package";
import { withdrawnIds } from "../exams/service";
import { Problem } from "../routes";
import type { ActivityRow, Reads } from "./types";
import { education, educationGate, noteText, spanIn, studyNote } from "./education";
import { cloudEligible } from "./eligibility";

/**
 * What a conversation is about. A reference names one of the learner's own records; every query
 * filters on the signed-in account, so another learner's id is simply not found. Work that is not
 * finished, or that belongs to an unfinished exam, is refused: its answers are not released yet.
 */
export type Evidence = {
  id: string;
  title: string;
  locator: string;
  kind: string;
  standing: "verified_source" | "learner_record" | "ai_estimate" | "teaching_note";
  visibility: "cloud" | "local";
  href: string | null;
  content: string;
  version?: string;
  /** How precisely a study note knows its evidence, and the only quotation it may show. */
  method?: EvidenceMethod;
  excerpt?: string | null;
};
export type Resolved = { card: ContextCard; evidence: Evidence[]; /** Words that help the search for guidance. */ topic: string; skill: string | null };

const cut = (text: string | null | undefined, n: number) => {
  const t = (text ?? "").replace(/[ \t]+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n), word = cut.lastIndexOf(" ");
  return `${cut.slice(0, word > n / 2 ? word : n - 1).replace(/[\s,;:.–-]+$/, "")}…`;
};
const gone = () => new Problem(404, "This record is not available. It may have been deleted.");
const DONE = sql.raw(`('completed','completed_with_uncertainty','partially_completed')`);
const ESTIMATE = "An AI estimate for practice, not an official IELTS score.";

type Criterion = { criterion: string; name?: string; band: number | null; basis?: string; rationale?: string; agreement?: string; weaknesses?: string[] };
export type ReportResult = {
  estimatedTaskBand?: number; practiceBand?: number | null; summary?: string; priorities?: string[]; criteria?: Criterion[]; disagreements?: string[]; limitations?: string[];
  annotations?: { category: string; quote: string; suggestion: string; explanation: string; severity: string }[];
  improvements?: { said: string; better: string; why: string }[]; transcript?: string | null; pronunciationEvidence?: string; measurements?: Record<string, unknown> | null;
};
const NAMES: Record<string, string> = {
  task_achievement: "Task Achievement", task_response: "Task Response", coherence_cohesion: "Coherence and Cohesion", lexical_resource: "Lexical Resource",
  grammatical_range_accuracy: "Grammatical Range and Accuracy", fluency_coherence: "Fluency and Coherence", pronunciation: "Pronunciation",
};
export const criterionName = (c: { criterion: string; name?: string }) => (c.name && c.name !== c.criterion ? c.name : (NAMES[c.criterion] ?? c.criterion));

/** Feedback (`j`) that was made on this server only, or partly from references or picture data that never leave it. */
const madeHere = sql`(j.mode = 'local' or (j.skill = 'writing' and (coalesce(jsonb_array_length(nullif(j.context->'referenceDifferences', 'null')), 0) > 0 or (j.context->'visual'->>'cloudEligible') = 'false')))`;

async function assessment(owner: string, id: string, audioConsent: boolean): Promise<Resolved> {
  const [j] = await rows<{ skill: "writing" | "speaking"; area: string | null; question: string | null; source: string | null; response: string; result: ReportResult; finished: string; here: boolean }>(sql`
    select j.skill, ${madeHere} here, r.prompt->>'area' area, r.prompt->>'question' question, r.prompt->>'source' source, r.response, j.result, j.finished::text finished
    from assessment_jobs j join submission_revisions r on r.id = j.revision_id and r.owner = j.owner
    where j.id = ${id} and j.owner = ${owner} and j.status in ${DONE} and j.result is not null
      and not exists(select 1 from exam_components x join exams e on e.id = x.exam_id where x.practice_id = r.session_id and e.status in ('ready','in_progress'))`);
  if (!j) throw gone();
  const speaking = j.skill === "speaking";
  const r = j.result;
  const band = r.estimatedTaskBand ?? r.practiceBand ?? null;
  const low = [...(r.criteria ?? [])].filter((c) => c.band !== null).sort((a, b) => (a.band as number) - (b.band as number))[0];
  const report = [
    `${j.area ?? j.skill}, assessed ${j.finished.slice(0, 10)}. ${band === null ? "No band estimate." : `Estimated ${band.toFixed(1)}.`} ${ESTIMATE}`,
    ...(r.criteria ?? []).map((c) => `${criterionName(c)}: ${c.band ?? "not assessed"}${c.agreement ? ` (${c.agreement})` : ""}. ${cut(c.basis ?? c.rationale, 400)}`),
    r.summary ? `Summary: ${cut(r.summary, 800)}` : "",
    r.priorities?.length ? `Priorities: ${r.priorities.map((p) => cut(p, 200)).join(" / ")}` : "",
    r.disagreements?.length ? `The reviewers disagreed: ${r.disagreements.map((d) => cut(d, 300)).join(" / ")}` : "",
    ...(r.annotations ?? []).slice(0, 14).map((a) => `Correction (${a.category}, ${a.severity}): "${cut(a.quote, 160)}" → "${cut(a.suggestion, 160)}". ${cut(a.explanation, 220)}`),
    speaking && r.pronunciationEvidence !== "one_audio_reviewer" ? "Nobody heard this recording: say nothing about pronunciation, intonation or accent." : "",
    r.limitations?.length ? `Limitations: ${r.limitations.slice(0, 4).map((l) => cut(l, 200)).join(" / ")}` : "",
  ].filter(Boolean).join("\n");
  const suggested = (r.improvements ?? []).slice(0, 8).map((i) => `"${cut(i.said, 160)}" → "${cut(i.better, 160)}". ${cut(i.why, 160)}`).join("\n");
  // A recording, and the words recognised from it, leave this server only with the separate voice consent.
  // Work marked on this server only, or partly from material that stays here, is not sent out later by asking about it.
  const spoken = j.here || (speaking && !audioConsent) ? "local" : "cloud";
  const href = `/assessments/${id}`;
  const label = `${speaking ? "Speaking" : "Writing"} feedback: ${j.area ?? "practice"}`;
  const evidence: Evidence[] = [{ id, title: "Your AI feedback report", locator: `${j.area ?? j.skill}, ${j.finished.slice(0, 10)}`, kind: "assessment", standing: "ai_estimate", visibility: spoken, href, content: `${report}${suggested ? `\nSuggested wording:\n${suggested}` : ""}` }];
  if (j.question) evidence.push({ id: `${id}:task`, title: "The task you answered", locator: j.area ?? j.skill, kind: "question", standing: "verified_source", visibility: (await cloudEligible([j.source])) ? "cloud" : "local", href, content: cut(j.question, 2500) });
  const own = speaking ? r.transcript : j.response;
  if (own?.trim()) evidence.push({ id: `${id}:answer`, title: speaking ? "What you said (machine transcript)" : "What you wrote", locator: speaking ? "Recognised by machine; it can contain errors that are not yours" : "Your submitted answer", kind: "answer", standing: "learner_record", visibility: spoken, href, content: cut(own, 7000) });
  return {
    skill: j.skill, topic: `${j.skill} ${low ? criterionName(low) : ""}`, evidence,
    card: {
      type: "assessment", id, label, href, detail: band === null ? "No band estimate" : `Estimated ${band.toFixed(1)} · AI estimate, not an official score`, localOnly: evidence.some((e) => e.visibility === "local"),
      suggestions: [
        low ? `Why is ${criterionName(low)} my lowest criterion here?` : "What should I improve first?",
        speaking ? "How could I extend one of my answers?" : "Show me how to rewrite my weakest paragraph.",
        r.disagreements?.length ? "Why did the two reviewers disagree?" : "Explain my most serious correction.",
      ],
    },
  };
}

type Detail = { id: string; input: { value: string | string[] } | null; correct: boolean; answer: string; explanation: string | null };
/** The part of a long text around the words of the answer, so the learner sees where it is. */
export function around(text: string, needle: string, size: number) {
  if (text.length <= size) return text;
  const words = needle.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  const lower = text.toLowerCase();
  const whole = needle.trim().length > 3 ? lower.indexOf(needle.trim().toLowerCase()) : -1;
  const at = whole >= 0 ? whole : words.map((w) => lower.indexOf(w)).find((i) => i >= 0);
  if (at === undefined || at < 0) return cut(text, size);
  const from = Math.max(0, at - size / 2);
  return `${from ? "…" : ""}${text.slice(from, from + size).trim()}…`;
}

/** The same, around a sentence whose place is known exactly. */
export function extract(text: string, at: { start: number; end: number } | null, needle: string, size: number) {
  if (!at || text.length <= size) return around(text, needle, size);
  const from = Math.max(0, Math.min(at.start - Math.floor((size - (at.end - at.start)) / 2), text.length - size));
  return `${from ? "…" : ""}${text.slice(from, from + size).trim()}${from + size < text.length ? "…" : ""}`;
}

async function practice(owner: string, id: string, item?: string): Promise<Resolved> {
  const [p] = await rows<{ v: string; skill: string; finished: string; result: { score?: number; total?: number; details: Detail[]; transcripts?: { id: string; transcript: string }[] } | null; exam: string | null; entity: string }>(sql`
    select p.v, p.skill, p.finished::text finished, s.result, x.exam_id exam, (select entity from selections where session_id = p.id order by ordinal limit 1) entity
    from practices p left join submissions s on s.session_id = p.id left join exam_components x on x.practice_id = p.id
    where p.id = ${id} and p.owner = ${owner} and p.status = 'completed' and p.skill in ('reading','listening')
      and not exists(select 1 from exam_components y join exams e on e.id = y.exam_id where y.practice_id = p.id and e.status in ('ready','in_progress'))`);
  if (!p?.result?.details) throw gone();
  const all = p.result.details;
  const chosen = item ? all.filter((d) => d.id === item) : all.filter((d) => !d.correct).slice(0, 6);
  if (item && !chosen.length) throw gone();
  const meta = await rows<{ id: string; number: number; group_id: string; kind: string | null; text: string; section: string; source: string; area: string; passage: string | null; transcript: string | null }>(sql`
    select i.id, i.number, b.id group_id, b.kind, b.instructions_and_items as text, s.id section, s.source, s.area, s.passage, s.transcript
    from items i join blocks b on b.v = i.v and b.id = i.group_id join sections s on s.v = b.v and s.id = b.section_id
    where i.v = ${p.v} and i.id = any(${`{${all.map((d) => JSON.stringify(d.id)).join(",")}}`}::text[])`);
  const of = new Map(meta.map((m) => [m.id, m]));
  // Corrected or withdrawn after the attempt: the score stays, the text is no longer shown anywhere.
  const withdrawn = await withdrawnIds([p.entity, ...new Set(meta.flatMap((m) => [m.section, m.group_id]))]);
  if (withdrawn) throw new Problem(409, "This material was corrected or withdrawn after your attempt, so it cannot be discussed.");
  const eligible = await cloudEligible(meta.map((m) => m.source));
  const visibility = eligible ? "cloud" : "local";
  const listening = p.skill === "listening";
  const right = all.filter((d) => d.correct).length;
  const href = p.exam ? `/exams/${p.exam}` : `/practice/${id}`;
  const area = meta[0]?.area ?? (listening ? "Listening" : "Reading");
  const kinds = new Map<string, { right: number; total: number }>();
  for (const d of all) {
    const k = of.get(d.id)?.kind ?? "other";
    const t = kinds.get(k) ?? { right: 0, total: 0 };
    kinds.set(k, { right: t.right + (d.correct ? 1 : 0), total: t.total + 1 });
  }
  const evidence: Evidence[] = [{
    id, title: `Your ${listening ? "Listening" : "Reading"} result`, locator: `${area}, ${p.finished.slice(0, 10)}`, kind: "result", standing: "learner_record", visibility: "cloud", href,
    content: `${right} of ${all.length} correct. By question type: ${[...kinds].map(([k, t]) => `${k} ${t.right}/${t.total}`).join("; ")}.`,
  }];
  // Published study notes, through the same gate as the search: the work is handed in and in no open exam.
  const lessons = await education();
  const [here, outside] = lessons
    ? await Promise.all([
        educationGate(owner, { external: false, cloudConsent: false, localOnly: true }),
        educationGate(owner, { external: true, cloudConsent: true, localOnly: false }),
      ])
    : [null, null];
  const noteOf = (d: Detail) => {
    const m = of.get(d.id);
    const record = lessons?.notes.get(d.id);
    return m && record && record.skill === p.skill && here?.chunkOf(record.canonicalResourceId) ? { record, note: studyNote(record, listening ? m.transcript : m.passage) } : null;
  };
  const shown = new Set<string>();
  for (const d of chosen) {
    const m = of.get(d.id);
    if (!m) continue;
    const given = d.input ? (Array.isArray(d.input.value) ? d.input.value.join(", ") : String(d.input.value)) : "";
    evidence.push({
      id: d.id, title: `Question ${m.number}`, locator: `${area}, question ${m.number}`, kind: "question", standing: "verified_source", visibility, href,
      content: [
        shown.has(m.group_id) ? "(same question group as above)" : cut(m.text, 1800),
        `The learner answered: ${given || "nothing"} (${d.correct ? "correct" : "incorrect"}). Accepted answer: ${d.answer}.`,
        d.explanation ? `Published explanation: ${cut(d.explanation, 900)}` : "No explanation is published for this question.",
      ].join("\n"),
    });
    shown.add(m.group_id);
    const found = noteOf(d);
    if (found)
      evidence.push({
        id: `${d.id}:note`, title: `Study note for question ${m.number}`, locator: found.record.questionType, kind: "study_note", standing: "teaching_note", visibility: visibility === "cloud" && outside?.chunkOf(found.record.canonicalResourceId) ? "cloud" : "local", href,
        version: lessons?.version, method: found.note.method, excerpt: (found.note.display?.length ?? 601) <= 600 ? found.note.display : found.note.excerpt, content: noteText(found.note, listening),
      });
  }
  // One extract per section, around the first question chosen from it: its verified sentence when there is one.
  const placeOf = (id: string, body: string) => {
    const at = lessons?.positions.get(id);
    const record = lessons?.notes.get(id);
    return at && record && here?.chunkOf(record.canonicalResourceId) ? spanIn(body, at, record.sourceEvidenceRef.excerpt ?? null) : null;
  };
  const first = new Map(chosen.flatMap((d) => (of.get(d.id) ? [[of.get(d.id)?.section as string, d] as const] : [])).reverse());
  for (const [section, d] of [...first].slice(0, 3)) {
    const m = meta.find((x) => x.section === section);
    const body = m?.passage ?? m?.transcript;
    if (m && body) evidence.push({ id: section, title: listening ? "Recording transcript" : "Passage", locator: `${area}, extract`, kind: listening ? "transcript" : "passage", standing: "verified_source", visibility, href, content: extract(body, listening ? null : placeOf(d.id, body), d.answer, item ? 5000 : 3000) });
  }
  const single = item ? of.get(item) : undefined;
  return {
    skill: p.skill, topic: `${p.skill} ${single?.kind ?? chosen.map((d) => of.get(d.id)?.kind ?? "")[0] ?? ""}`, evidence,
    card: {
      type: "practice", id, ...(item ? { item } : {}), label: single ? `Question ${single.number}: ${area}` : `${area}: ${right} of ${all.length} correct`,
      detail: single ? (chosen[0].correct ? "You answered this correctly" : "You answered this incorrectly") : `${all.length - right} to look at again`, href, localOnly: !eligible,
      suggestions: single
        ? [chosen[0].correct ? "Why is this answer right?" : "Why is my answer wrong?", `Where is the evidence in the ${listening ? "recording" : "passage"}?`, "How should I approach this question type?"]
        : ["What do my mistakes have in common?", "Explain the first question I got wrong.", "Which question type should I practise?"],
      ...(item ? { note: noteOf(chosen[0])?.note ?? null } : {}),
    },
  };
}

/** Feedback the learner kept on this server, or on a recording without the voice consent, is not sent out in a summary either. */
async function keptHere(owner: string, which: ReturnType<typeof sql>, audioConsent: boolean) {
  const [k] = await rows<{ kept: boolean }>(sql`select exists(select 1 from assessment_jobs j join submission_revisions r on r.id = j.revision_id
    where j.owner = ${owner} and j.result is not null and ${which} and (${madeHere} or (j.skill = 'speaking' and not ${audioConsent}))) kept`);
  return k.kept;
}

async function exam(owner: string, id: string, prefs: { audioConsent: boolean }, read: Reads): Promise<Resolved> {
  const [e] = await rows<{ status: string }>(sql`select status from exams where id = ${id} and owner = ${owner}`);
  if (!e) throw gone();
  if (e.status !== "completed") throw new Problem(409, "The tutor can discuss this exam when it is finished.");
  const d = await read.exam(owner, id);
  const parts = d.results?.components ?? [];
  const kept = await keptHere(owner, sql`r.session_id in (select practice_id from exam_components where exam_id = ${id})`, prefs.audioConsent);
  const href = `/exams/${id}`;
  const band = (b: { low: number; high: number } | null) => (b ? (b.low === b.high ? b.low.toFixed(1) : `${b.low.toFixed(1)} to ${b.high.toFixed(1)}`) : null);
  const evidence: Evidence[] = parts.flatMap((p): Evidence[] => {
    const name = `${p.skill[0].toUpperCase()}${p.skill.slice(1)}`;
    const base = { id: `${id}:${p.position}`, locator: `${d.title}, ${d.finished?.slice(0, 10) ?? ""}`, kind: "exam", visibility: "cloud" as const, href: `${href}#section-${p.position}` };
    if (p.objective) return [{ ...base, title: `${name} result`, standing: "learner_record", content: `${p.objective.raw} of ${p.objective.maximum} correct${p.band ? `, estimated band ${band(p.band)}` : ""}. ${p.objective.types.map((t) => `${t.name} ${t.correct}/${t.total}`).join("; ")}. ${p.objective.unanswered} not answered. ${p.bandNote}` }];
    if (p.productive) return [{ ...base, title: `${name} estimates`, standing: "ai_estimate", visibility: kept ? "local" : "cloud", content: `${p.band ? `Estimated band ${band(p.band)}. ` : ""}${p.productive.criteria.map((c) => `${c.name} ${c.band ?? "not assessed"}`).join("; ") || "Not assessed yet."} ${p.productive.items.map((i) => `${i.label}: ${i.state}`).join("; ")}. ${p.bandNote}` }];
    return [];
  });
  evidence.push({ id, title: "Overall", locator: d.title, kind: "exam", standing: "ai_estimate", visibility: kept ? "local" : "cloud", href, content: `${d.results?.overall ? `Estimated overall ${band(d.results.overall)}. ` : ""}${d.results?.overallNote ?? ""}` });
  return {
    skill: null, topic: "IELTS Academic mock test results and strategy", evidence,
    card: {
      type: "exam", id, label: d.title, href, detail: d.finished ? `Finished ${d.finished.slice(0, 10)}` : null, localOnly: kept,
      suggestions: ["What should I work on first after this mock?", "What do these results say about my timing?", "How do I read these estimates?"],
    },
  };
}

async function word(owner: string, v: string, id: string): Promise<Resolved> {
  const [e] = await rows<{ word: string; source: string; level: string; guideword: string | null; sense_id: string | null; notes: string | null }>(sql`
    select e.word, e.source, e.level, e.guideword, e.sense_id, c.notes from vocabulary e left join cards c on c.id = e.id and c.owner = ${owner} where e.v = ${v} and e.id = ${id}`);
  if (!e) throw gone();
  const senses = await sensesOf(v, e.word, id, e.sense_id);
  const open = senses.length > 0 && (await cloudEligible(senses.map((s) => s.source)));
  const href = `/vocabulary/${id}`;
  const evidence: Evidence[] = senses.map((s, i) => ({ id: s.id, title: `“${e.word}”: ${i === 0 && s.id === e.sense_id ? "matched meaning" : `meaning ${i + 1}`}`, locator: "Open English WordNet", kind: "dictionary_sense", standing: "verified_source", visibility: open ? "cloud" : "local", href, content: senseText(e.word, s) }));
  if (!evidence.length) evidence.push({ id, title: `“${e.word}”`, locator: "Your vocabulary list", kind: "vocabulary", standing: "verified_source", visibility: "local", href, content: `Word: ${e.word}${e.guideword ? ` (${e.guideword})` : ""}, level ${e.level}. No dictionary meaning is linked.` });
  if (e.notes?.trim()) evidence.push({ id: `${id}:note`, title: "Your note", locator: "Your vocabulary deck", kind: "note", standing: "learner_record", visibility: "cloud", href, content: cut(e.notes, 800) });
  return {
    skill: null, topic: `vocabulary ${e.word}`, evidence,
    card: { type: "word", id, label: `“${e.word}”`, detail: senses[0] ? cut(senses[0].definitions[0], 120) : null, href, localOnly: evidence.some((x) => x.visibility === "local"), suggestions: [`Use “${e.word}” in three IELTS Writing sentences.`, `Which words go together with “${e.word}”?`, "Test me on this word."] },
  };
}
export type Sense = { id: string; source: string; definitions: string[]; examples: string[]; members: string[] };
export const senseText = (w: string, s: Sense) => `${w}: ${s.definitions.join("; ")}.${s.examples.length ? ` Examples: ${s.examples.slice(0, 3).join(" / ")}.` : ""}${s.members.length > 1 ? ` Same meaning: ${s.members.filter((m) => m.toLowerCase() !== w.toLowerCase()).slice(0, 8).join(", ")}.` : ""}`;
export function sensesOf(v: string, w: string, entry: string | null, confirmed: string | null) {
  return rows<Sense>(sql`select s.id, s.source, s.definitions, s.examples, s.members from senses s where s.v = ${v} and s.id in (
      select sense from candidates where v = ${v} and entry = ${entry} union select ${confirmed}::text
      union select unnest(l.senses) from lexemes l where l.v = ${v} and lower(l.lemma) = lower(${w}))
    order by (s.id = ${confirmed}::text) desc nulls last, s.id limit 5`);
}

async function textbook(owner: string, id: string, page?: number): Promise<Resolved> {
  const [b] = await rows<{ metadata: { title: string }; position: { resource?: string; page?: number } | null }>(sql`
    select b.metadata, (select position from wb_positions p where p.book = b.id and p.owner = ${owner}) position from wb_books b where b.id = ${id}
      and exists(select 1 from wb_resources r where r.book = b.id and r.published)`);
  if (!b) throw gone();
  const at = page ?? b.position?.page ?? null;
  // The document the learner has open; otherwise the student's book.
  const [doc] = await rows<{ v: string; asset: string; title: string }>(sql`
    select r.v, r.asset, r.metadata->>'title' title from wb_resources r where r.book = ${id} and r.published and r.metadata->>'category' <> 'audio'
      ${at ? sql`and r.metadata->'pages' @> ${JSON.stringify([at])}::jsonb` : sql``}
    order by (r.asset = ${b.position?.resource ?? ""}) desc, (r.metadata->>'category' = 'student-book') desc, r.metadata->>'title' limit 1`);
  if (page && !doc) throw gone();
  const evidence: Evidence[] = [];
  const href = `/textbooks/${id}/reader`;
  const base = { visibility: "local" as const, href }; // commercial material: never leaves this server
  let unit: { title: string; number: number } | null = null;
  if (doc && at) {
    const [u] = await rows<{ title: string; unit_number: number; learning_objectives: string[]; skills: string[]; printed_start_page: number | null; pdf_start_page: number }>(sql`
      select title, unit_number, learning_objectives, skills, printed_start_page, pdf_start_page from wb_textbook_units
      where v = ${doc.v} and asset = ${doc.asset} and book_id = ${id} and ${at} between pdf_start_page and pdf_end_page order by pdf_start_page desc limit 1`);
    // Name a printed page only where the unit map gives one.
    const place = `${doc.title}, ${u?.printed_start_page ? `page ${u.printed_start_page + at - u.pdf_start_page}` : `document page ${at}`}`;
    if (u) {
      unit = { title: u.title, number: u.unit_number };
      evidence.push({ ...base, id: `${id}:u${u.unit_number}`, title: u.title, locator: doc.title, kind: "textbook_unit", standing: "verified_source", content: `Skills: ${u.skills.join(", ") || "not listed"}.${u.learning_objectives.length ? ` Aims: ${u.learning_objectives.join("; ")}.` : ""}` });
    }
    const [text] = await rows<{ body: string }>(sql`select p.body from wb_pages p join assets a on a.id = p.asset and a.v = p.v where p.v = ${doc.v} and p.asset = ${doc.asset} and p.page = ${at} and p.page = any(a.pages)`);
    if (text?.body.trim()) evidence.push({ ...base, id: `${id}:p${at}`, title: b.metadata.title, locator: place, kind: "textbook_page", standing: "verified_source", content: cut(text.body, 6000) });
    const open = await rows<{ exercise_number: string; title: string; done: boolean }>(sql`
      select e.exercise_number, e.title, exists(select 1 from wb_exercise_attempts a where a.exercise_id = e.id and a.owner = ${owner}) done
      from wb_textbook_exercises e where e.v = ${doc.v} and e.asset = ${doc.asset} and e.published and ${at} between e.page_start and coalesce(e.page_end, e.page_start) order by e.exercise_number limit 8`);
    if (open.length) evidence.push({ ...base, id: `${id}:ex${at}`, title: "Exercises on this page", locator: place, kind: "exercises", standing: "learner_record", content: open.map((x) => `Exercise ${x.exercise_number} (${x.title}): ${x.done ? "the learner has answered it" : "NOT answered yet: guide the learner, do not give the answer"}`).join("\n") });
  }
  return {
    skill: null, topic: unit?.title ?? b.metadata.title, evidence,
    card: { type: "textbook", id, ...(at ? { page: at } : {}), label: b.metadata.title, detail: unit ? unit.title : at ? `Page ${at}` : null, href, localOnly: true, suggestions: ["Explain the main point of this page.", "Give me a hint for the first exercise.", "Test me on the vocabulary here."] },
  };
}

async function workbook(owner: string, id: string, activity?: string): Promise<Resolved> {
  const [s] = await rows<{ body: Package; current: string }>(sql`select c.body, s.current from wb_sessions s join wb_courses c on c.id = s.course and c.version = s.version where s.id = ${id} and s.owner = ${owner}`);
  if (!s) throw gone();
  const tries = await rows<{ activity: string; response: string[]; correct: boolean | null }>(sql`select distinct on (activity) activity, response, correct from wb_attempts where session_id = ${id} order by activity, id desc`);
  const latest = new Map(tries.map((t) => [t.activity, t]));
  const all = activities(s.body);
  const target = activity ?? s.current;
  const a = all.find((x) => x.id === target);
  if (!a) throw gone();
  const lesson = s.body.units.flatMap((u) => u.lessons).find((l) => l.activities.some((x) => x.id === a.id));
  const t = latest.get(a.id);
  const own = await cloudEligible(["atlas-academic"]);
  const href = `/workbook/${id}`;
  const base = { visibility: own ? ("cloud" as const) : ("local" as const), href };
  const evidence: Evidence[] = [
    { ...base, id: `${a.id}:lesson`, title: lesson?.title ?? a.title, locator: s.body.title, kind: "lesson", standing: "teaching_note", content: [a.learn, a.example ? `Example: ${a.example}` : ""].filter(Boolean).join("\n") },
    {
      ...base, id: a.id, title: a.title, locator: `${s.body.title}, ${lesson?.title ?? "activity"}`, kind: "activity", standing: "verified_source",
      content: [cut(a.prompt, 3000), a.options?.length ? `Options: ${a.options.join(" | ")}` : "",
        // The key is released by an attempt, as in the Workbook itself.
        t ? `The learner answered: ${t.response.join(", ")} (${t.correct === null ? "self-assessed" : t.correct ? "correct" : "incorrect"}). ${a.answers ? `Accepted: ${a.answers.join(" or ")}. ` : ""}${a.explanation}` : "The learner has NOT answered yet: guide them, do not give the answer.",
      ].filter(Boolean).join("\n"),
    },
  ];
  return {
    skill: a.skill ?? null, topic: `${lesson?.title ?? ""} ${a.title}`, evidence,
    card: { type: "workbook", id, activity: a.id, label: a.title, detail: `${s.body.title}${lesson ? `, ${lesson.title}` : ""}`, href, localOnly: !own, suggestions: t && t.correct === false ? ["Why is my answer wrong?", "Explain the rule with another example.", "Give me a similar question."] : ["Explain this lesson more simply.", "Give me a hint.", "Give me another example."] },
  };
}

async function interview(owner: string, id: string, prefs: { audioConsent: boolean }): Promise<Resolved> {
  const [i] = await rows<{ mode: string; topic: string; practice_id: string; status: string; created: string }>(sql`
    select i.mode, i.topic, i.practice_id, p.status, i.created::text created from speaking_interviews i join practices p on p.id = i.practice_id where i.id = ${id} and i.owner = ${owner}`);
  if (!i) throw gone();
  if (i.status === "in_progress") throw new Problem(409, "The tutor can discuss this interview when it is finished.");
  const reports = await rows<{ ordinal: number; result: ReportResult | null; status: string }>(sql`
    select distinct on (r.ordinal) r.ordinal, j.result, j.status from assessment_jobs j join submission_revisions r on r.id = j.revision_id where j.owner = ${owner} and r.session_id = ${i.practice_id} order by r.ordinal, j.created desc`);
  const href = `/speaking/examiner/${id}`;
  const kept = await keptHere(owner, sql`r.session_id = ${i.practice_id}`, prefs.audioConsent);
  const content = reports.length
    ? reports.map((r) => `Part ${r.ordinal + 1}: ${r.result ? (r.result.criteria ?? []).map((c) => `${criterionName(c)} ${c.band ?? "not assessed"}`).join(", ") : r.status}. ${(r.result?.priorities ?? []).join(" / ")}`).join("\n")
    : "Recorded; no feedback has been requested yet.";
  return {
    skill: "speaking", topic: `speaking ${i.topic}`,
    evidence: [{ id, title: `${i.mode === "guided" ? "Guided practice" : "Mock interview"}: ${i.topic}`, locator: i.created.slice(0, 10), kind: "interview", standing: reports.some((r) => r.result) ? "ai_estimate" : "learner_record", visibility: kept ? "local" : "cloud", href, content: `${content}\n${ESTIMATE}` }],
    card: { type: "interview", id, label: `Interview: ${i.topic}`, detail: i.mode === "guided" ? "Guided practice" : "Mock interview", href, localOnly: kept, suggestions: ["How can I extend my Part 1 answers?", "How should I structure a Part 2 talk?", "What makes a good Part 3 answer?"] },
  };
}

async function plan(owner: string, v: string, prefs: { audioConsent: boolean }, read: Reads): Promise<Resolved> {
  const p = await read.plan(owner, v);
  const todays: ActivityRow[] = p.days.find((d) => d.date === p.today)?.activities ?? [];
  const kept = await keptHere(owner, sql`true`, prefs.audioConsent);
  const why = p.exists ? [...p.constraints, p.next ? `Next: ${p.next.title}. ${p.next.reason.text}` : "", ...p.priorities.slice(0, 3).map((x) => `Priority ${x.skill}: ${x.reason.text}`)].filter(Boolean).join("\n") : "";
  const content = p.exists
    ? [`Today (${p.today}): ${todays.map((a) => `${a.title} (${a.minutes} min, ${a.status})`).join("; ") || "nothing planned"}.`].join("\n")
    : "No study plan has been created yet.";
  const base = { locator: p.today, kind: "plan", standing: "learner_record" as const, href: "/learning" };
  return {
    skill: null, topic: "IELTS study plan",
    evidence: [
      { ...base, id: "plan", title: "Your study plan", visibility: "cloud", content: cut(content, 3000) },
      // The reasons are drawn from feedback. An external provider does not get them if any of it was kept here.
      ...(why ? [{ ...base, id: "plan:reasons", title: "Why the plan suggests this", visibility: kept ? ("local" as const) : ("cloud" as const), content: cut(why, 3000) }] : []),
    ],
    card: { type: "plan", id: "current", label: "Your study plan", detail: p.next ? `Next: ${p.next.title}` : null, href: "/learning", localOnly: false, suggestions: ["Why is this my next activity?", "I have only 15 minutes today. What matters most?", "How should I prepare in the last week?"] },
  };
}

/** Throws 404 for a record that is not this learner's, and 409 for one whose answers are not released. */
export async function resolve(owner: string, v: string, ref: ContextRef, prefs: { audioConsent: boolean }, read: Reads): Promise<Resolved> {
  switch (ref.type) {
    case "assessment": return assessment(owner, ref.id, prefs.audioConsent);
    case "practice": return practice(owner, ref.id, ref.item);
    case "exam": return exam(owner, ref.id, prefs, read);
    case "word": return word(owner, v, ref.id);
    case "textbook": return textbook(owner, ref.id, ref.page);
    case "workbook": return workbook(owner, ref.id, ref.activity);
    case "interview": return interview(owner, ref.id, prefs);
    case "plan": return plan(owner, v, prefs, read);
  }
}
