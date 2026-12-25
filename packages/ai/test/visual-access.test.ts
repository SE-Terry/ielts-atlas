import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { syntheticVisualV1 } from "../../contracts/ai";
import { testTarget } from "../../database/test-target";

// Who gets the description of a Task 1 picture, through the real query and the real picture check. Synthetic data.
const url = testTarget(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: url.href });
const database = `atlas_test_${randomUUID().replaceAll("-", "")}`;
const assets = mkdtempSync(join(tmpdir(), "atlas-visual-"));
url.pathname = `/${database}`;
Object.assign(process.env, { DATABASE_URL: url.href, ASSET_ROOT: assets });

let store: typeof import("../../database");
const jobs: Record<string, string> = {};
const picture = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="42" height="10"/></svg>');
const id = createHash("sha256").update(picture).digest("hex");

beforeAll(async () => {
  await admin.query(`create database ${database}`);
  store = await import("../../database");
  await (await import("../../database/migrate")).migrate();
  mkdirSync(join(assets, id.slice(0, 2)));
  const path = `${id.slice(0, 2)}/${id}.svg`;
  writeFileSync(join(assets, path), picture);
  const { sql, rows } = store;
  await rows(sql`insert into versions(v, manifest) values('demo-v1', '{}')`);
  await rows(sql`insert into publication values(true, 'demo-v1')`);
  await rows(sql`insert into assets(v, id, path, size, mime, delivery) values('demo-v1', ${id}, ${path}, ${picture.length}, 'image/svg+xml', 'file')`);
  await rows(sql`insert into sources(v, id) values('demo-v1', 'atlas-academic')`);
  await rows(sql`insert into canonical(v, id, body) values('demo-v1', 'demo', 'Q')`);
  await rows(sql`insert into identities(id, kind) values('demo', 'prompt')`);
  await rows(sql`insert into prompts(v, id, canonical_id, source, original_id, origin, area, skill, ready, asset)
    values('demo-v1', 'demo', 'demo', 'atlas-academic', 'demo', 'original', 'Academic Writing Task 1', 'writing', true, ${id})`);
  await rows(sql`insert into ai_visual_evidence(v, prompt_id, asset, sha256, metadata)
    values('demo-v1', 'demo', ${id}, ${id}, ${JSON.stringify({ ...syntheticVisualV1, sha256: id })}::jsonb)`);
  for (const owner of ["pilot", "other"]) {
    await rows(sql`insert into "user"(id, name, email, "emailVerified", "createdAt", "updatedAt") values(${owner}, 'Test', ${`${owner}@example.test`}, true, now(), now())`);
    const [p] = await rows<{ id: string }>(sql`insert into practices(owner, v, skill, mode, status) values(${owner}, 'demo-v1', 'writing', 'individual', 'completed') returning id`);
    const [r] = await rows<{ id: string }>(sql`insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum)
      values(${owner}, ${p.id}, 0, 'writing', 'demo', ${JSON.stringify({ question: "Q", asset: id, source: "atlas-academic", page: null })}::jsonb, 'An essay.', 2, ${randomUUID()}) returning id`);
    const [j] = await rows<{ id: string }>(sql`insert into assessment_jobs(owner, revision_id, skill, mode, status, rubric_version, prompt_version)
      values(${owner}, ${r.id}, 'writing', 'dual', 'queued', 'r1', 'p1') returning id`);
    jobs[owner] = j.id;
  }
}, 60_000);
afterAll(async () => {
  store?.pool.on("error", () => {});
  await store?.pool.end();
  await admin.query(`drop database if exists ${database} with (force)`);
  await admin.end();
  rmSync(assets, { recursive: true, force: true });
});

it("gives a description only to learners who have the companion, while the switch is on, and never to the cloud", async () => {
  const { reviewerEvidence } = await import("../assessment/service");
  const { aiConfigSchema } = await import("../config");
  const { MockAIProvider } = await import("../providers/mock");
  const base = { AI_ENABLED: "true", AI_BETA_USERS: "*", AI_WRITING_ENABLED: "true", COMPANION_ENABLED: "true", COMPANION_USERS: "pilot", AI_PRACTICE_VISUAL_LOCAL_ENABLED: "true" };
  const providers = {
    local: { provider: new MockAIProvider("local", []) },
    gemini: { provider: new MockAIProvider("gemini", [], { external: true, image: true }) },
  };
  const ask = async (owner: string, more: Record<string, string> = {}, which: "local" | "gemini" = "local") => {
    // biome-ignore lint/suspicious/noExplicitAny: only the fields this step reads
    const e = await reviewerEvidence({ id: jobs[owner], owner } as any, { config: aiConfigSchema.parse({ ...base, ...more }), providers } as any, which, "demo");
    return [e.structured, e.original, e.audit.withheld];
  };
  const none = [null, null, true];
  expect(await ask("pilot")).toEqual([syntheticVisualV1.data, null, false]);
  expect(await ask("other")).toEqual(none);
  expect(await ask("pilot", {}, "gemini")).toEqual(none);
  // Each of these alone closes it, also for the pilot.
  for (const off of [{ AI_PRACTICE_VISUAL_LOCAL_ENABLED: "false" }, { COMPANION_ENABLED: "false" }, { COMPANION_USERS: "" }, { AI_BETA_USERS: "other" }, { AI_ENABLED: "false" }] as Record<string, string>[])
    expect([off, await ask("pilot", off)]).toEqual([off, none]);
  // The whole family later: one change of the list.
  expect(await ask("other", { COMPANION_USERS: "*" })).toEqual([syntheticVisualV1.data, null, false]);
});

it("keeps the description when the owner publishes a revision, also for work begun before it, but only with the same picture", async () => {
  const { reviewerEvidence } = await import("../assessment/service");
  const { aiConfigSchema } = await import("../config");
  const { MockAIProvider } = await import("../providers/mock");
  const { rows, sql } = store;
  const config = aiConfigSchema.parse({ AI_ENABLED: "true", AI_BETA_USERS: "*", AI_WRITING_ENABLED: "true", COMPANION_ENABLED: "true", COMPANION_USERS: "*", AI_PRACTICE_VISUAL_LOCAL_ENABLED: "true" });
  const structured = async (job: string) =>
    // biome-ignore lint/suspicious/noExplicitAny: only the fields this step reads
    (await reviewerEvidence({ id: job, owner: "pilot" } as any, { config, providers: { local: { provider: new MockAIProvider("local", []) } } } as any, "local", "demo")).structured;
  /** What "Publish revision" leaves behind: a copy of the edition under a new name that says where it came from. */
  const revise = async (v: string, manifest: object) => {
    await rows(sql`insert into versions(v, manifest) values(${v}, ${JSON.stringify(manifest)}::jsonb)`);
    await rows(sql`insert into assets(v, id, path, size, mime, delivery) select ${v}, id, path, size, mime, delivery from assets where v='demo-v1'`);
    await rows(sql`insert into sources(v, id) values(${v}, 'atlas-academic')`);
    await rows(sql`insert into canonical(v, id, body) values(${v}, 'demo', 'Q, corrected')`);
    await rows(sql`insert into prompts(v, id, canonical_id, source, original_id, origin, area, skill, ready, asset)
      select ${v}, id, canonical_id, source, original_id, origin, area, skill, ready, asset from prompts where v='demo-v1'`);
    await rows(sql`update publication set v=${v}`);
  };
  const begin = async (v: string) => {
    const [p] = await rows<{ id: string }>(sql`insert into practices(owner, v, skill, mode, status) values('pilot', ${v}, 'writing', 'individual', 'completed') returning id`);
    const [r] = await rows<{ id: string }>(sql`insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum)
      values('pilot', ${p.id}, 0, 'writing', 'demo', ${JSON.stringify({ question: "Q", asset: id, source: "atlas-academic", page: null })}::jsonb, 'An essay.', 2, ${randomUUID()}) returning id`);
    const [j] = await rows<{ id: string }>(sql`insert into assessment_jobs(owner, revision_id, skill, mode, status, rubric_version, prompt_version)
      values('pilot', ${r.id}, 'writing', 'dual', 'queued', 'r1', 'p1') returning id`);
    return j.id;
  };
  try {
    await revise("curated-1", { curated: { origin: "demo-v1", base: "demo-v1" } });
    expect(await structured(await begin("curated-1"))).toEqual(syntheticVisualV1.data);
    expect(await structured(jobs.pilot)).toEqual(syntheticVisualV1.data); // begun before the revision
    await rows(sql`insert into assets(v, id, path, size, mime, delivery) values('curated-1', ${"b".repeat(64)}, 'bb/other.svg', 1, 'image/svg+xml', 'file')`);
    await rows(sql`update prompts set asset=${"b".repeat(64)} where v='curated-1'`);
    expect(await structured(jobs.pilot)).toBeNull(); // the revision shows another picture
    await revise("another-import", {});
    expect(await structured(await begin("another-import"))).toBeNull(); // nobody reviewed that edition
    expect(await structured(jobs.pilot)).toBeNull();
  } finally {
    await rows(sql`update publication set v='demo-v1'`);
  }
});
