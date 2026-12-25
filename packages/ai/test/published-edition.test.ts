import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testTarget } from "../../database/test-target";

// The search index and a new catalogue version: nothing the AI needs may go missing between the two. Synthetic data.
const url = testTarget(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: url.href });
const database = `atlas_test_${randomUUID().replaceAll("-", "")}`;
url.pathname = `/${database}`;
process.env.DATABASE_URL = url.href;
let store: typeof import("../../database");

const publish = async (v: string, curated?: { origin: string; base: string }) => {
  const { rows, sql } = store;
  await rows(sql`insert into versions(v, manifest) values(${v}, ${JSON.stringify(curated ? { curated } : {})}::jsonb) on conflict do nothing`);
  await rows(sql`insert into publication values(true, ${v}) on conflict(singleton) do update set v=excluded.v`);
};
const chunk = (id: string, v: string, locator: string) => store.rows(store.sql`
  insert into knowledge_chunks(id, v, source, record, kind, skill, task, locator, title, content, checksum, local_only)
  values(${id}, ${v}, 'ielts', ${id}, 'band_descriptor', 'writing', 'task1', ${locator}, 'T', 'Criteria text', 'c', false)`);

beforeAll(async () => {
  await admin.query(`create database ${database}`);
  store = await import("../../database");
  await (await import("../../database/migrate")).migrate();
  await publish("imported");
  await chunk("criteria", "imported", "page:1");
  await chunk("lesson", "imported", "p10c:writing:1");
}, 60_000);
afterAll(async () => {
  store?.pool.on("error", () => {});
  await store?.pool.end();
  await admin.query(`drop database if exists ${database} with (force)`);
  await admin.end();
});

it("keeps the official criteria within reach from the moment a revision is published, and refuses another edition's", async () => {
  const { rubricChunks } = await import("../retrieval");
  const found = async () => (await rubricChunks("writing", "task1", false)).some((h) => h.id === "criteria");
  expect(await found()).toBe(true);
  await publish("curated-1", { origin: "imported", base: "imported" });
  expect(await found()).toBe(true);
  await store.rows(store.sql`update knowledge_chunks set v='curated-1' where id='criteria'`); // the index has followed
  await publish("curated-2", { origin: "imported", base: "curated-1" });
  expect(await found()).toBe(true);
  await publish("another-import");
  expect(await found()).toBe(false);
});

it("follows a new version without a restart, once, and leaves the reviewed lessons where they are", async () => {
  const { refreshIndex } = await import("../retrieval");
  await publish("curated-3", { origin: "imported", base: "curated-2" });
  expect(await refreshIndex()).toMatchObject({ drafted: expect.any(Number) });
  const { rows, sql } = store;
  expect(await rows(sql`select id, v from knowledge_chunks where id in ('criteria', 'lesson')`)).toEqual([{ id: "lesson", v: "imported" }]); // 'criteria' is in no catalogue table: no longer produced
  expect((await rows<{ n: number }>(sql`select count(*)::int n from knowledge_chunks where v='curated-3'`))[0].n).toBeGreaterThan(0);
  expect(await refreshIndex()).toBeNull();
});
