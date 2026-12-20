import assert from "node:assert/strict";
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:55461");
assert.ok(["/atlas_integration_e2e", "/atlas_workbook_e2e"].includes(db.pathname));
const { pool } = await import("../packages/database/index.ts");
const tx = await pool.connect();
try {
  await tx.query("begin");
  const {
    rows: [s],
  } = await tx.query(
    "select id,owner,course,version,current from wb_sessions where course='foundation' and exists (select from wb_attempts where session_id=wb_sessions.id) limit 1",
  );
  assert.ok(s, "Run workbook-check first");
  for (const [query, id] of [
    ["update wb_courses set body=body where id=$1", s.course],
    ["update wb_attempts set response=response where session_id=$1", s.id],
  ]) {
    await tx.query("savepoint integrity");
    await assert.rejects(tx.query(query, [id]), /rows are immutable/);
    await tx.query("rollback to integrity");
  }
  const {
    rows: [next],
  } = await tx.query("select max(version)+1 as v from wb_courses where id=$1", [s.course]);
  await tx.query(
    "insert into wb_courses(id,version,body) select id,$3,jsonb_set(body,'{version}',to_jsonb($3::int)) from wb_courses where id=$1 and version=$2",
    [s.course, s.version, next.v],
  );
  await tx.query("insert into wb_sessions(owner,course,version,current) values($1,$2,$3,$4)", [
    s.owner,
    s.course,
    next.v,
    s.current,
  ]);
  const { rows } = await tx.query(
    "select s.id,count(a.id)::int as attempts from wb_sessions s left join wb_attempts a on a.session_id=s.id where s.owner=$1 and s.course=$2 and s.version in ($3,$4) group by s.id,s.version order by s.version",
    [s.owner, s.course, s.version, next.v],
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, s.id);
  assert.ok(rows[0].attempts > 0);
  assert.equal(rows[1].attempts, 0);
  console.log("New version starts independently. Original attempts remain immutable.");
} finally {
  await tx.query("rollback");
  tx.release();
  await pool.end();
}
