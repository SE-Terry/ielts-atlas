/** Put synthetic exam material, its synthetic approvals and the learners' settings into a test database. */
import { pool } from "../packages/database";
import { approveFixtures, seedExamFixtures } from "./exam-fixtures";

const f = await seedExamFixtures(pool, String(process.env.ASSET_ROOT));
await approveFixtures(pool, f);
const { rows } = await pool.query("select kind, count(*)::int n from exam_certifications where basis='synthetic' group by kind order by kind");
console.log(rows.map((r) => `${r.kind}: ${r.n}`).join(", "));
await pool.end();
