import { mkdirSync, writeFileSync } from "node:fs";
import { pool, log } from "../database";
import { publish, stage } from "./index";
mkdirSync("reports", { recursive: true });
try {
  const result = await publish(stage(), process.argv.includes("--dry-run"));
  log.info({ ...result, manifest: result.manifest.counts });
  if (!result.dry)
    writeFileSync("reports/phase3-dataset-import-report.json", JSON.stringify(result, null, 2));
} catch (e) {
  const error =
    e instanceof Error
      ? e.cause instanceof Error
        ? e.cause.message
        : e.message.slice(0, 500)
      : "Import failed";
  log.error({ error });
  writeFileSync("reports/phase3-failure.json", JSON.stringify({ error }));
  process.exitCode = 1;
} finally {
  await pool.end();
}
