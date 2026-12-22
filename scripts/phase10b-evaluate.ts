/** Scripted, isolated catalogue-clone audit. Prints only counts and test outcomes. */
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { pool, rows, sql } from "../packages/database";
import { aiConfigSchema, createProviders } from "../packages/ai";
import { prepareWriting, writingExecutors } from "../packages/ai/assessment/service";
import { searchProfile } from "../packages/ai/retrieval";
import { retrieveTutor } from "../packages/ai/tutor";
import type { Job } from "../packages/ai/orchestrator";

const target = new URL(String(process.env.DATABASE_URL));
assert(
  target.host === "127.0.0.1:55491" &&
    target.pathname === "/atlas_test_b10_ai" &&
    target.username === "atlas_p7" &&
    !target.search,
);
const config = aiConfigSchema.parse({
  AI_TEST_PROVIDERS: "scripted",
  LOCAL_AI_CONTEXT_TOKENS: "16384",
  LOCAL_AI_LONG_CONTEXT_MODEL: "scripted-long",
});
const providers = createProviders(config);
const owner = randomUUID();
try {
  await rows(
    sql`insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt") values(${owner},'Synthetic',${owner + "@example.invalid"},true,now(),now())`,
  );
  await rows(
    sql`insert into learner_ai_preferences(owner,mode,cloud_consent_version,cloud_consent_at) values(${owner},'dual','cloud-2026-12-17',now())`,
  );
  const tasks = await rows<{
    id: string;
    source: string;
    v: string;
    asset: string;
    page: number;
    visual: string;
    question: string;
  }>(sql`
    select p.id,p.source,p.v,p.asset,p.page,p.visual,b.body question from prompts p join publication pub on pub.v=p.v
    join canonical b on b.id=p.canonical_id and b.v=p.v
    where p.ready and p.area='Academic Writing Task 1' and (p.source in ('idp','ielts') or exists(select 1 from ai_visual_evidence e where e.prompt_id=p.id and e.v=p.v)) order by p.id`);
  const count = { official: 0, structured: 0, withheld: 0 };
  for (const task of tasks) {
    const [session] = await rows<{ id: string }>(
      sql`insert into practices(owner,v,skill,mode,status) values(${owner},${task.v},'writing','individual','completed') returning id`,
    );
    const prompt = { ...task, module: "Academic", area: "Academic Writing Task 1", task: 1 };
    const [revision] = await rows<{
      id: string;
    }>(sql`insert into submission_revisions(owner,session_id,ordinal,skill,prompt_id,prompt,response,words,checksum)
      values(${owner},${session.id},0,'writing',${task.id},${JSON.stringify(prompt)},'The diagram shows changes over time in an example town.',10,${randomUUID()}) returning id`);
    const [job] =
      await rows<Job>(sql`insert into assessment_jobs(owner,revision_id,skill,mode,status,rubric_version,prompt_version,consent_version)
      values(${owner},${revision.id},'writing','dual','evaluating','test','test','cloud-2026-12-17') returning *`);
    job.context = await prepareWriting(job);
    for (const provider of ["local", "gemini"]) {
      const result = await writingExecutors({ config, providers }).review(
        {
          job_id: job.id,
          id: randomUUID(),
          role: "review:" + provider,
          provider,
          status: "running",
          attempts: 1,
          output: null,
          error: null,
        },
        job,
        new AbortController().signal,
      );
      const { evidence: e } = result.usage as {
        evidence: { image: boolean; structured: boolean; withheld: boolean };
      };
      const atlas = task.source === "atlas-academic";
      assert.equal(e.image, provider === "gemini" && !atlas);
      assert.equal(e.structured, provider === "local" && atlas);
      if (e.image) count.official++;
      if (e.structured) count.structured++;
      if (e.withheld) count.withheld++;
    }
  }
  console.log(count);
  const cases = [
    ["writing", "coherence cohesion paragraph organisation", "band_descriptor"],
    ["writing", "task achievement overview key features", "band_descriptor"],
    ["speaking", "fluency pronunciation", "band_descriptor"],
    ["speaking", "lexical resource pronunciation", "band_descriptor"],
    ["writing", "grammatical range accuracy", "band_descriptor"],
  ];
  for (const [skill, query, expected] of cases) {
    const h = await retrieveTutor(
      { authority: { owner, subject: owner, cloudConsent: true, localOnly: false }, query, external: true },
      skill,
    );
    console.log({ skill, expected, rank: h.findIndex((x) => x.kind === expected) + 1, coverage: h.length });
    assert(h.every((x) => !x.localOnly));
  }
  for (const [task, query] of [
    ["task1", "chart compares"],
    ["task2", "people believe"],
  ]) {
    const h = await searchProfile("assessment_examples", query, {
      module: "Academic",
      skill: "writing",
      task,
      external: true,
    });
    console.log({ task, examples: h.length });
    assert(h.every((x) => !x.localOnly && x.kind === "examiner_script"));
  }
  const books = await rows<{ id: string }>(
    sql`select id from knowledge_chunks where source='commercial-textbook-intel' and kind='reading_explanation' limit 5`,
  );
  assert.equal(books.length, 5);
  for (const external of [true, false]) {
    const h = await retrieveTutor({
      authority: { owner, subject: owner, cloudConsent: true, localOnly: false },
      query: "",
      ids: books.map((x) => x.id),
      external,
    });
    assert.equal(h.length, 0);
  }
  console.log({ protected: books.length });
} finally {
  await pool.end();
}
