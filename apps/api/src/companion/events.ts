import type { TutorError } from "../../../../packages/contracts";
import type { TutorEventV1 } from "../../../../packages/contracts/ai";

/**
 * The events of one attempt, worked out from the stored row, so any connection can take them up at any
 * point: queued is 0, generating 1, the checked text starts at 2. `after` is the last one received.
 */
const CHUNK = 160;
const REASON: Partial<Record<TutorError, "restricted" | "quota" | "invalid_output">> = { exam_active: "restricted", context_gone: "restricted", budget: "quota", invalid_output: "invalid_output" };
type Row = { status: string; stage: string | null; content: string; error: string | null };

export function eventsAfter(id: string, after: number, m: Row): TutorEventV1[] {
  const at = (seq: number) => ({ v: 1 as const, id, seq });
  const waiting = m.status === "pending" && (m.stage === "queued" || m.stage === "preparing");
  const all: TutorEventV1[] = [{ ...at(0), type: "queued" }];
  if (m.status === "failed" || m.status === "cancelled") {
    const end = at(Math.max(after + 1, 1));
    all.push(m.status === "cancelled" ? { ...end, type: "cancelled" } : { ...end, type: "failed", reason: REASON[m.error as TutorError] ?? "unavailable" });
  } else if (!waiting) {
    all.push({ ...at(1), type: "generating" });
    if (m.status === "complete") {
      const chunks = m.content.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, "gu")) ?? [];
      all.push(...chunks.map((text, i): TutorEventV1 => ({ ...at(2 + i), type: "delta", text })), { ...at(2 + chunks.length), type: "complete" });
    }
  }
  return all.filter((e) => e.seq > after);
}
