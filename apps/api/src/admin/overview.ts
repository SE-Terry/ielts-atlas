import { coverage } from "../coverage";
import { Router } from "express";
import { z } from "zod";
import { rows, sql } from "../../../../packages/database";
import { poolFor } from "../exams/pool";
import { handle, none } from "./http";

/** One query batch of real counts for the admin Overview. No model calls, no probes. */
export const overview = Router();

handle(overview, "get", "/overview", none, none, async () => {
  const [users] = await rows(sql`select count(*) filter (where role='learner' and status<>'pending')::int learners, count(*) filter (where status='pending')::int waiting, count(*) filter (where role='owner')::int owners,
      count(*) filter (where status='active')::int active, count(*) filter (where status='disabled')::int disabled,
      count(*) filter (where status='archived')::int archived,
      (select count(distinct owner)::int from practices where started >= now()-interval '7 days') active_week
    from "user"`);
  const recent = await rows(sql`select u.name, max(p.started) last from practices p join "user" u on u.id=p.owner
    group by u.id,u.name order by last desc limit 5`);
  const [library] = await rows(sql`select (select count(*)::int from wb_books) books,
      count(*) filter (where a.mime='application/pdf')::int pdfs, count(*) filter (where a.mime='application/pdf' and r.published)::int pdfs_published,
      count(*) filter (where a.mime like 'audio/%')::int recordings, count(*) filter (where a.mime like 'audio/%' and r.published)::int recordings_published,
      coalesce(sum(a.duration) filter (where a.mime like 'audio/%'),0)::float8 audio_seconds,
      count(*) filter (where not r.published)::int unpublished,
      coalesce(sum(cardinality(a.pages)) filter (where a.mime='application/pdf' and r.published),0)::int pages
    from wb_resources r join assets a on a.v=r.v and a.id=r.asset`);
  const [bank] = await rows(sql`select (select v from publication) version,
      (select count(*)::int from prompts p where p.v=(select v from publication) and p.skill='writing') writing,
      (select count(*)::int from prompts p where p.v=(select v from publication) and p.skill='speaking') speaking,
      (select count(*)::int from sections s where s.v=(select v from publication) and s.area like '%Reading') reading,
      (select count(*)::int from sections s where s.v=(select v from publication) and s.area='Listening') listening,
      (select count(*)::int from vocabulary x where x.v=(select v from publication)) vocabulary,
      (select count(*)::int from catalog_edits where state='pending') pending_edits`);
  const [curriculum] = await rows(sql`select count(distinct id)::int courses, count(*) filter (where published)::int published_versions,
      coalesce(sum(jsonb_array_length(body->'units')) filter (where published and version=(select max(version) from wb_courses c2 where c2.id=wb_courses.id and c2.published)),0)::int units
    from wb_courses`);
  const [mappings] = await rows(sql`select count(*) filter (where state='verified')::int verified, count(*) filter (where state='probable')::int probable,
      count(*) filter (where state='ambiguous')::int ambiguous, count(*) filter (where state='unresolved')::int unresolved
    from admin_audio_mappings where superseded is null`);
  const [imports] = await rows(sql`select count(*) filter (where status='reviewing')::int reviewing, count(*) filter (where status in ('waiting','validating','storing'))::int running,
      count(*) filter (where status='failed')::int failed from admin_imports`);
  const [ai] = await rows(sql`select
      count(*) filter (where status='queued')::int queued,
      count(*) filter (where status in ('preparing','evaluating','reconciling','finalizing','retry_scheduled'))::int processing,
      count(*) filter (where status in ('completed','completed_with_uncertainty') and finished >= now()-interval '7 days')::int completed_week,
      count(*) filter (where status='partially_completed' and finished >= now()-interval '7 days')::int partial_week,
      count(*) filter (where status='failed' and finished >= now()-interval '7 days')::int failed_week,
      (select count(*)::int from assessment_events where stage='retry' and at >= now()-interval '7 days') retries_week,
      round(percentile_cont(0.5) within group (order by extract(epoch from (finished-created))) filter (where finished >= now()-interval '7 days' and status like 'completed%'))::int median_seconds
    from assessment_jobs`);
  const [textbookIntelligence] = await rows(sql`select
      (select count(*)::int from wb_textbook_units where validation_state in ('verified','extracted')) units,
      (select count(*)::int from wb_textbook_exercises where published) interactive_exercises,
      (select count(*)::int from wb_textbook_exercises where published and interactive_mode='objective') objective_exercises,
      (select count(*)::int from wb_textbook_exercises where published and interactive_mode<>'objective') guided_exercises,
      (select count(*)::int from wb_audio_alignments where validation_state='verified') verified_audio,
      (select coalesce(sum(cardinality(page_numbers)),0)::int from wb_audio_alignments where validation_state='verified') verified_page_links,
      (select count(*)::int from wb_audio_alignments where validation_state<>'verified') audio_review_queue,
      (select count(*)::int from wb_audio_alignments where transcript_provenance='publisher_verified') publisher_transcripts`);
  const [retrieval] = await rows(sql`select
      count(*)::int total_chunks,
      count(*) filter (where local_only)::int local_only_chunks,
      count(*) filter (where kind='examiner_script' and module='Academic')::int academic_examiner_chunks,
      count(*) filter (where kind='reading_explanation')::int reading_explanations,
      count(*) filter (where kind='listening_explanation')::int listening_explanations,
      count(*) filter (where kind='textbook')::int textbook_chunks
    from knowledge_chunks`);
  // Counted by the exam engine, so an approval of an older revision is not included.
  const pool = await poolFor(String(bank.version));
  const live = (l: { issues: unknown[]; certified: { basis: string } | null }[]) => l.filter((x) => !x.issues.length && x.certified?.basis === "editorial").length;
  const approved = {
    reading_paper: live(pool.papers.filter((x) => x.skill === "reading")), listening_paper: live(pool.papers.filter((x) => x.skill === "listening")),
    writing_task: live(pool.tasks), speaking_scenario: live(pool.scenarios),
  };
  return { approved, users, recent, library, bank, curriculum, mappings, imports, ai, textbookIntelligence, retrieval, coverage: await coverage(String(bank.version)) };
});

export const auditLog = Router();
handle(
  auditLog,
  "get",
  "/audit",
  none,
  z.object({
    action: z.string().max(80).optional(),
    target: z.string().max(200).optional(),
    outcome: z.enum(["success", "denied", "failed"]).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  async ({ q }) => {
    const items = await rows(sql`select id,at,actor_label,action,target_type,target_id,outcome,summary,request_id,count(*) over() total
      from admin_audit where (${q.action ?? null}::text is null or action like ${`${q.action ?? ""}%`})
        and (${q.target ?? null}::text is null or target_id=${q.target ?? ""})
        and (${q.outcome ?? null}::text is null or outcome=${q.outcome ?? ""})
      order by id desc limit ${q.limit} offset ${q.offset}`);
    return { items, total: Number(items[0]?.total ?? 0) };
  },
);
