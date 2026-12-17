import { sql, rows, db } from "../database";
import type { AIConfig } from "./config";
import { costUsd } from "./pricing";
import type { GenerateResult, ProviderError } from "./types";

/** Spending counted against the caps: settled actual cost, or the reservation while open or uncertain. */
const SPENT = sql`coalesce(sum(case when status='settled' then actual_usd when status in ('reserved','uncertain') then reserved_usd else 0 end),0)::float8`;

export class BudgetExceeded extends Error {
  constructor(readonly scope: "daily" | "monthly") {
    super(`The ${scope} AI budget is used up`);
  }
}

/** Current spend (UTC day and month) for usage reporting. */
export async function spending() {
  const [r] = await rows<{ day: number; month: number }>(sql`
    select (select ${SPENT} from ai_usage where created >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') as day,
           (select ${SPENT} from ai_usage where created >= date_trunc('month', now() at time zone 'utc') at time zone 'utc') as month`);
  return r;
}

/**
 * Reserve the estimated cost of a paid call before sending it. A transaction-level advisory
 * lock serialises reservations, so concurrent workers cannot both pass the cap.
 */
export async function reserve(
  config: AIConfig,
  call: { provider: string; model: string; purpose: string; owner?: string | null; jobId?: string | null; estimatedUsd: number },
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(55001)`);
    const [s] = (
      await tx.execute<{ day: number; month: number }>(sql`
      select (select ${SPENT} from ai_usage where created >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') as day,
             (select ${SPENT} from ai_usage where created >= date_trunc('month', now() at time zone 'utc') at time zone 'utc') as month`)
    ).rows;
    if (s.day + call.estimatedUsd > config.AI_DAILY_BUDGET_USD) throw new BudgetExceeded("daily");
    if (s.month + call.estimatedUsd > config.AI_MONTHLY_BUDGET_USD) throw new BudgetExceeded("monthly");
    const [row] = (
      await tx.execute<{ id: string }>(sql`
      insert into ai_usage(provider,model,purpose,owner,job_id,status,reserved_usd)
      values(${call.provider},${call.model},${call.purpose},${call.owner ?? null},${call.jobId ?? null},'reserved',${call.estimatedUsd})
      returning id`)
    ).rows;
    return Number(row.id);
  });
}

/** Record a finished call. Free (local) calls are recorded without a reservation. */
export async function settle(
  config: AIConfig,
  reservation: number | null,
  call: { provider: string; purpose: string; owner?: string | null; jobId?: string | null; local: boolean },
  result: GenerateResult,
) {
  const actual = costUsd(result.model, result.usage, { local: call.local, overridesJson: config.AI_PRICING_JSON });
  const u = result.usage;
  if (reservation === null) {
    await rows(sql`
      insert into ai_usage(provider,model,purpose,owner,job_id,status,actual_usd,input_tokens,output_tokens,thought_tokens,audio_input_tokens,latency_ms,provider_request_id,settled)
      values(${call.provider},${result.modelVersion ?? result.model},${call.purpose},${call.owner ?? null},${call.jobId ?? null},'settled',${actual},
             ${u.inputTokens},${u.outputTokens},${u.thoughtTokens},${u.audioInputTokens},${result.latencyMs},${result.providerRequestId},now())`);
    return actual;
  }
  await rows(sql`
    update ai_usage set status='settled', model=${result.modelVersion ?? result.model}, actual_usd=${actual},
      input_tokens=${u.inputTokens}, output_tokens=${u.outputTokens}, thought_tokens=${u.thoughtTokens},
      audio_input_tokens=${u.audioInputTokens}, latency_ms=${result.latencyMs}, provider_request_id=${result.providerRequestId}, settled=now()
    where id=${reservation}`);
  return actual;
}

/** A call that failed: release the reservation if nothing was billed, keep it as uncertain otherwise. */
export async function fail(reservation: number | null, error: ProviderError | Error) {
  if (reservation === null) return;
  const uncertain = "outcomeUnknown" in error && error.outcomeUnknown;
  await rows(sql`update ai_usage set status=${uncertain ? "uncertain" : "released"}, error=${error.message.slice(0, 500)}, settled=now() where id=${reservation}`);
}
