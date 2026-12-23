// Compare history reads using a session-only synthetic table on the preview.
import { Client } from "pg";
import assert from "node:assert/strict";
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55491");
assert.match(url.pathname, /^\/atlas_e2e_(p11b|d10)$/);
assert(!url.search && !url.hash);
const client = new Client({ connectionString: url.href });
await client.connect();
try {
  await client.query(`create temporary table turns as
    select 1 conversation_id, n created, case when n%2=0 then 'assistant' else 'user' end as role,
    repeat('a',1200)||n content, 'complete' status, 'gemini' provider, n%6=0 local_only
    from generate_series(1,200) n`);
  await client.query("create index on turns(conversation_id,created)");
  await client.query("analyze turns");
  const cloud = "role='assistant' and provider='gemini' and not local_only";
  for (const external of [true, false]) {
    const times = [[], []];
    for (let i = 0; i < 32; i++) {
      const pair = [];
      for (const bounded of [i % 2, 1 - (i % 2)]) {
        const query = `select created,role,${bounded ? "left(content,800)" : "content"} content, (${cloud}) as cloud
          from turns where conversation_id=1 and status='complete'
          ${bounded && external ? `and ${cloud}` : ""}
          order by created ${bounded ? "desc,role asc limit 4" : "asc,role desc"}`;
        const start = performance.now();
        const { rows } = await client.query(query);
        if (bounded) rows.reverse();
        pair[bounded] = rows
          .filter((m) => !external || m.cloud)
          .slice(-4)
          .map((m) => ({ ...m, content: m.content.slice(0, 800) }));
        if (i >= 2) times[bounded].push(performance.now() - start);
      }
      assert.deepEqual(...pair);
    }
    console.log({
      external,
      medianMs: times.map((t) =>
        t
          .sort((a, b) => a - b)
          .slice(14, 16)
          .reduce((a, b) => (a + b) / 2),
      ),
    });
  }
} finally {
  await client.end();
}
