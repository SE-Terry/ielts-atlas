/** Private operator tool. Dry-run by default. Never changes cloud grants. */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { visualV1 } from "../packages/contracts/ai";
import { db, pool, rows, sql } from "../packages/database";
import { checkedAsset } from "../packages/database/assets";

const records = z
  .array(visualV1)
  .min(1)
  .max(500)
  .parse(JSON.parse(readFileSync(process.argv[2], "utf8")));
const apply = process.argv[3] === "--apply";
try {
  await db.transaction(async (tx) => {
    for (const record of records) {
      const [asset] = await rows<{ path: string }>(
        sql`select a.path from prompts p join publication pub on pub.v=p.v
        join assets a on a.v=p.v and a.id=p.asset where p.id=${record.promptId} and p.v=${record.version}
        and p.ready and p.source='atlas-academic' and p.area='Academic Writing Task 1'
        and p.visual=${record.data.kind === "mixed" ? "multiple" : record.data.kind}
        and a.delivery='file' and a.mime like 'image/%' and a.id=${record.sha256} for share`,
        tx,
      );
      if (!asset || !checkedAsset(record.sha256, asset.path).data.length)
        throw new Error("Visual version or asset mismatch");
      if (apply)
        await rows(
          sql`insert into ai_visual_evidence(v,prompt_id,asset,sha256,metadata)
        values(${record.version},${record.promptId},${record.sha256},${record.sha256},${JSON.stringify(record)})`,
          tx,
        );
    }
  });
  console.log({ checked: records.length, applied: apply });
} finally {
  await pool.end();
}
