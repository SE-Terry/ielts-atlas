/**
 * Phase 8 resource adapter: what the published catalogue can contribute to an Academic
 * examination, with the reasons a component is not usable. It reads the canonical catalogue and
 * exam_certifications only; nothing is ingested or copied. General Training Reading and Writing
 * are never loaded. See docs/phase8-resource-contract.md for how this relates to the Phase 9
 * `candidateQuery` / `academicReadiness` services.
 */
import { type Connection, db, rows, sql } from "../../../../packages/database";
import { questionType } from "../learning/evidence";
import { scenarios as curated } from "../scenarios";
import { type Certified, type Basis, hashOf, type Issue, type Paper, paperIssues, type Pool, type Scenario, scenarioId, type Section, type SpeakingPrompt, SYNTHETIC_SOURCE, syntheticAllowed, type Task, uniq } from "./resource";

type Cert = { id: string; kind: string; entity: string; digest: string; members: string[]; topic: string | null; origin: "source" | "editorial"; bounds: Section["bounds"]; basis: Basis };
const sha = (x: ReturnType<typeof sql>) => sql`encode(sha256(convert_to(${x},'UTF8')),'hex')`;

export async function loadPool(v: string, tx: Connection = db, synthetic = syntheticAllowed()): Promise<Pool> {
  const certs = await rows<Cert>(
    sql`select id, kind, entity, digest, members, topic, origin, bounds, basis from exam_certifications where revoked is null ${synthetic ? sql`` : sql`and basis='editorial'`}`,
    tx,
  );
  const cert = (kind: string, entity: string, digest: string): (Cert & { basis: Basis }) | null => certs.find((c) => c.kind === kind && c.entity === entity && c.digest === digest) ?? null;
  const slim = (c: Cert | null): Certified => (c ? { id: c.id, basis: c.basis } : null);
  const reviewed = new Map((await rows<{ key: string; recommended: boolean }>(sql`select concat_ws(':',kind,entity,digest) as key, recommended from exam_evidence where kind in ('reading_paper','listening_paper')`, tx)).map((r) => [r.key, r.recommended]));
  const gone = new Set((await rows<{ entity: string }>(sql`select distinct entity from catalog_edits where op='withdraw' and state<>'discarded'`, tx)).map((r) => r.entity));

  const sectionRows = await rows<{
    id: string; area: Section["area"]; source: string; test_id: string | null; page: number; audio: string | null; duration: number | null;
    text_ok: boolean; pages_ok: boolean; key_ok: boolean; audio_ok: boolean; transcript_ok: boolean; permission_ok: boolean; digest: string; name: string | null;
    groups: { id: string; kind: string | null; ready: boolean; first: number; last: number; text: boolean; items: { id: string; number: number; answer: boolean }[] | null }[] | null;
  }>(sql`
    select s.id, s.area, s.source, s.test_id, s.page, s.audio, m.duration::float8 duration, pa.name,
      length(trim(coalesce(s.passage,'')))>0 text_ok,
      coalesce(a.delivery='pages' and s.end_page>=s.page and array(select generate_series(s.page,s.end_page)) <@ a.pages, false) pages_ok,
      (k.id is not null and length(trim(coalesce(s.key_text,'')))>0) key_ok,
      coalesce(m.delivery='file' and m.mime like 'audio/%', false) audio_ok,
      length(trim(coalesce(s.transcript,'')))>0 transcript_ok,
      length(trim(coalesce(src.permission,'')))>0 permission_ok,
      ${sha(sql`jsonb_build_array(s.id,s.area,s.asset,s.page,s.end_page,s.audio,s.passage,s.transcript,s.key_asset,s.key_text,
        (select jsonb_agg(jsonb_build_array(b.id,b.kind,b.ready,b.first,b.last,b.instructions_and_items,
          (select jsonb_agg(jsonb_build_array(i.id,i.number,i.answer,i.explanation) order by i.number,i.id) from items i where i.v=b.v and i.group_id=b.id)) order by b.first,b.id)
          from blocks b where b.v=s.v and b.section_id=s.id))::text`)} digest,
      (select jsonb_agg(jsonb_build_object('id',b.id,'kind',b.kind,'ready',coalesce(b.ready,false),'first',b.first,'last',b.last,'text',length(trim(b.instructions_and_items))>0,
        'items',(select jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'answer',length(trim(i.answer))>0) order by i.number) from items i where i.v=b.v and i.group_id=b.id)) order by b.first,b.id)
        from blocks b where b.v=s.v and b.section_id=s.id) groups
    from sections s join sources src on src.v=s.v and src.id=s.source
      left join papers pa on pa.v=s.v and pa.id=s.test_id
      left join assets a on a.v=s.v and a.id=s.asset left join assets k on k.v=s.v and k.id=s.key_asset left join assets m on m.v=s.v and m.id=s.audio
    where s.v=${v} and s.area in ('Academic Reading','Listening') ${synthetic ? sql`` : sql`and s.source<>${SYNTHETIC_SOURCE}`}
    order by s.test_id nulls last, s.page, s.id`, tx);
  const sections = sectionRows.map((r): Section => {
    const groups = r.groups ?? [];
    const issues: Issue[] = [];
    const listening = r.area === "Listening";
    if (!groups.length || groups.some((g) => !g.ready)) issues.push("not_ready");
    if (groups.some((g) => !g.text)) issues.push("missing_instructions");
    if (groups.some((g) => (g.items ?? []).some((i) => !i.answer))) issues.push("missing_answer");
    if (groups.some((g) => (g.items ?? []).length !== g.last - g.first + 1 || (g.items ?? []).some((i, n) => i.number !== g.first + n))) issues.push("numbering");
    if (!r.pages_ok) issues.push("missing_pages");
    if (!r.key_ok) issues.push("missing_key");
    if (!r.permission_ok) issues.push("no_permission");
    if (listening ? !r.audio_ok : false) issues.push("missing_audio");
    if (listening && !r.transcript_ok) issues.push("missing_transcript");
    if (!listening && !r.text_ok) issues.push("missing_text");
    if (gone.has(r.id) || groups.some((g) => gone.has(g.id) || (g.items ?? []).some((i) => gone.has(i.id)))) issues.push("withdrawn");
    const c = cert(listening ? "listening_part" : "reading_section", r.id, r.digest);
    return {
      id: r.id, area: r.area, source: r.source, test: r.test_id, order: r.page,
      first: Math.min(...groups.map((g) => g.first)), last: Math.max(...groups.map((g) => g.last)),
      groups: groups.map((g) => ({ id: g.id, type: questionType(g.kind), first: g.first, last: g.last, items: (g.items ?? []).length })),
      audio: r.audio, duration: c?.bounds ? (c.bounds.endMs - c.bounds.startMs) / 1000 : r.duration, digest: r.digest, issues, certified: slim(c), bounds: c?.bounds ?? null,
    };
  });
  const names = new Map(sectionRows.filter((r) => r.test_id).map((r) => [r.test_id as string, r.name ?? r.source]));
  const papers: Paper[] = [];
  const add = (id: string, skill: Paper["skill"], name: string, list: Section[]) => {
    const digest = hashOf(list.map((s) => s.digest));
    const issues = paperIssues(skill, list);
    if (gone.has(id)) issues.push("withdrawn");
    const kind = skill === "reading" ? "reading_paper" : "listening_paper";
    const recommended = reviewed.get(`${kind}:${id}:${digest}`);
    papers.push({ id, skill, name, source: list[0].source, sections: list, digest, issues: uniq(issues), certified: slim(cert(kind, id, digest)), review: recommended === undefined ? null : recommended ? "proposed" : "practice" });
  };
  const byTest = new Map<string, Section[]>();
  for (const s of sections) if (s.test) byTest.set(s.test, [...(byTest.get(s.test) ?? []), s]);
  for (const [id, list] of byTest) add(id, list[0].area === "Listening" ? "listening" : "reading", names.get(id) ?? id, list);
  // A complete Listening test stored as one section with one recording.
  for (const s of sections) if (s.area === "Listening" && !s.test && s.first === 1 && s.last === 40) add(s.id, "listening", s.source, [s]);

  const promptRows = await rows<{
    id: string; canonical_id: string; skill: string; part: number; source: string; visual: string | null; asset: string | null; page: number | null; themes: string[] | null; topic: string | null;
    ready: boolean; body_ok: boolean; cue_ok: boolean; questions: number; visual_ok: boolean; permission_ok: boolean; digest: string;
  }>(sql`
    select p.id, p.canonical_id, p.skill, p.part, p.source, p.visual, p.asset, p.page, p.themes, p.topic, p.ready,
      length(trim(b.body))>0 body_ok, length(trim(coalesce(p.cue,'')))>0 cue_ok, coalesce(cardinality(p.questions),0) questions,
      coalesce((a.delivery='pages' and p.page=any(a.pages)) or (a.delivery='file' and a.mime like 'image/%'),false) visual_ok,
      length(trim(coalesce(src.permission,'')))>0 permission_ok,
      ${sha(sql`jsonb_build_array(p.id,p.area,p.part,p.asset,p.page,p.visual,p.cue,p.questions,b.body)::text`)} digest
    from prompts p join canonical b on b.v=p.v and b.id=p.canonical_id join sources src on src.v=p.v and src.id=p.source
      left join assets a on a.v=p.v and a.id=p.asset
    where p.v=${v} and (p.skill='speaking' or (p.skill='writing' and p.module='Academic')) ${synthetic ? sql`` : sql`and p.source<>${SYNTHETIC_SOURCE}`}
    order by p.id`, tx);
  const tasks: Task[] = [];
  const speaking: SpeakingPrompt[] = [];
  for (const r of promptRows) {
    const issues: Issue[] = [];
    if (!r.ready) issues.push("not_ready");
    if (!r.permission_ok) issues.push("no_permission");
    if (gone.has(r.id)) issues.push("withdrawn");
    if (r.skill === "writing") {
      if (!r.body_ok) issues.push("missing_text");
      if (r.part === 1 && (!r.visual || !r.asset || !r.visual_ok)) issues.push("missing_visual");
      if (r.part !== 1 && r.asset && !r.visual_ok) issues.push("missing_pages");
      tasks.push({ id: r.id, canonical: r.canonical_id, part: r.part as 1 | 2, source: r.source, visual: r.visual, asset: r.asset, page: r.page, themes: r.themes ?? [], digest: r.digest, issues, certified: slim(cert("writing_task", r.id, r.digest)) });
    } else {
      if (r.part === 2 && !r.cue_ok) issues.push("missing_cue");
      if (r.part !== 2 && r.questions < (r.part === 1 ? 3 : 2)) issues.push("missing_questions");
      speaking.push({ id: r.id, part: r.part as 1 | 2 | 3, source: r.source, topic: r.topic, questions: r.questions, digest: r.digest, issues });
    }
  }
  const bySpeaking = new Map(speaking.map((s) => [s.id, s]));
  // Approved scenarios, then the curated pairings that nobody has approved yet. The id depends only on
  // the three prompts, so a curated scenario keeps its identity when it is approved or withdrawn.
  const wanted = new Map<string, { topic: string | null; origin: Scenario["origin"]; members: string[] }>();
  for (const c of certs) if (c.kind === "speaking_scenario") wanted.set(c.entity, { topic: c.topic, origin: c.origin, members: c.members });
  for (const s of curated) {
    const id = scenarioId(s.ids);
    if (!wanted.has(id) && s.ids.some((m) => bySpeaking.has(m))) wanted.set(id, { topic: s.topic, origin: "editorial", members: s.ids });
  }
  const scenarios = [...wanted].map(([id, s]): Scenario => {
    const members = s.members.map((m) => bySpeaking.get(m)).filter((x): x is SpeakingPrompt => Boolean(x));
    const issues: Issue[] = members.flatMap((m) => m.issues);
    if (members.length !== 3 || members.some((m, i) => m.part !== i + 1)) issues.push("structure");
    if (gone.has(id)) issues.push("withdrawn");
    const digest = hashOf(members.map((m) => m.digest));
    return { id, topic: s.topic, origin: s.origin, members, digest, issues: uniq(issues), certified: slim(cert("speaking_scenario", id, digest)) };
  });
  return { v, papers, sections, tasks, speaking, scenarios };
}

let cached: { key: string; pool: Pool } | null = null;
/** The pool for a version, reused until an approval, withdrawal, review record or catalogue edit changes. */
export async function poolFor(v: string): Promise<Pool> {
  const [r] = await rows<{ key: string }>(sql`select concat_ws(':', ${v}::text, ${syntheticAllowed()}::text,
    (select count(*) || '/' || count(revoked) || '/' || coalesce(max(created)::text,'') || '/' || coalesce(max(revoked)::text,'') from exam_certifications),
    (select coalesce(max(id),0) || '/' || count(*) filter (where op='withdraw' and state<>'discarded') from catalog_edits),
    (select md5(coalesce(string_agg(concat_ws(':',kind,entity,digest,recommended),',' order by kind,entity,digest),'')) from exam_evidence)) as key`);
  if (cached?.key !== r.key) cached = { key: r.key, pool: await loadPool(v) };
  return cached.pool;
}
