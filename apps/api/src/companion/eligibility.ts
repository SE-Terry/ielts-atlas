import { rows, sql } from "../../../../packages/database";

/**
 * Which catalogue sources may be sent to an external provider. The decision belongs to
 * ai_source_policy (Phase 10B); this only reads it. A source without an entry stays local.
 */
export async function cloudEligible(sources: (string | null | undefined)[]): Promise<boolean> {
  const list = [...new Set(sources)];
  if (!list.length || list.some((s) => !s)) return false;
  const ok = await rows<{ source: string }>(sql`select source from ai_source_policy where cloud_eligible and source = any(${`{${list.map((s) => JSON.stringify(s)).join(",")}}`}::text[])`);
  return ok.length === list.length;
}
