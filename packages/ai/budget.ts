import { z } from "zod";
import { sql, rows, db, type Connection } from "../database";
import type { GeminiPause } from "../contracts/ai";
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
export async function spending(c: Connection = db) {
  const [r] = await rows<{ day: number; month: number; operational: number }>(
    sql`
    with bounds as (select date_trunc('day',now(),'UTC') d, date_trunc('month',now(),'UTC') m)
    select (select ${SPENT} from ai_usage,bounds where created>=d) + coalesce(sum(usd) filter(where occurred>=d),0)::float8 as day,
           (select ${SPENT} from ai_usage,bounds where created>=m) + coalesce(sum(usd),0)::float8 as month,
           coalesce(sum(usd),0)::float8 operational from ai_operational_costs,bounds where occurred>=m`,
    c,
  );
  return r;
}

/** The most one dual assessment has cost here. With less than this left, a review could stop halfway. */
const ONE_ASSESSMENT_USD = 0.1;

/** Until when Gemini rests because a shared limit is used up; null while it can be used. Limits count UTC days and months. */
export function pauseOf(config: Pick<AIConfig, "AI_DAILY_BUDGET_USD" | "AI_MONTHLY_BUDGET_USD">, spent: { day: number; month: number }, now = new Date()): GeminiPause | null {
  const start = (month: number, day: number) => new Date(Date.UTC(now.getUTCFullYear(), month, day)).toISOString();
  if (spent.month + ONE_ASSESSMENT_USD > config.AI_MONTHLY_BUDGET_USD) return { until: start(now.getUTCMonth() + 1, 1), reason: "month" };
  if (spent.day + ONE_ASSESSMENT_USD > config.AI_DAILY_BUDGET_USD) return { until: start(now.getUTCMonth(), now.getUTCDate() + 1), reason: "day" };
  return null;
}
export const geminiPause = async (config: AIConfig) => pauseOf(config, await spending());

export const costEntry = z.strictObject({
  entry: z.uuid(),
  evidence: z.string().trim().min(1).max(200),
  expense: z.union([
    z.strictObject({ reverses: z.uuid() }),
    z.strictObject({
      occurred: z.iso.datetime(),
      provider: z.string().trim().min(1).max(64),
      purpose: z.enum(["benchmark", "enrichment", "external"]),
      usd: z.number().positive().max(999999).multipleOf(0.000001),
    }),
  ]),
});

/** An invoice records an incurred liability even when it takes the total over budget. */
export async function recordExpense(actor: string, input: z.infer<typeof costEntry>) {
  const { entry, evidence, expense } = costEntry.parse(input);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(55001)`);
    const [allowed] = await rows(
      sql`select 1 from "user" where id=${actor} and role='owner' and status='active' for share`,
      tx,
    );
    if (!allowed) throw new Error("Owner required");
    const values =
      "reverses" in expense
        ? sql`select occurred,provider,-usd,purpose,entry from ai_operational_costs where entry=${expense.reverses} and reverses is null`
        : sql`select ${expense.occurred}::timestamptz,${expense.provider}::text,${expense.usd}::numeric,${expense.purpose}::text,null::uuid where ${expense.occurred}::timestamptz<=now()`;
    const [saved] = await rows(
      sql`insert into ai_operational_costs(entry,evidence,actor,occurred,provider,usd,purpose,reverses)
      select ${entry},${evidence},${actor},x.* from (${values}) x on conflict do nothing returning entry`,
      tx,
    );
    return { entry, recorded: Boolean(saved) };
  });
}

/**
 * Reserve the estimated cost of a paid call before sending it. A transaction-level advisory
 * lock serialises reservations, so concurrent workers cannot both pass the cap.
 */
export async function reserve(
  config: AIConfig,
  call: {
    provider: string;
    model: string;
    purpose: string;
    owner?: string | null;
    jobId?: string | null;
    estimatedUsd: number;
  },
): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(55001)`);
    const s = await spending(tx);
    if (!Number.isFinite(call.estimatedUsd) || call.estimatedUsd < 0) throw new Error("Invalid reservation");
    const estimate = Math.ceil(call.estimatedUsd * 1e6) / 1e6;
    if (s.day + estimate > config.AI_DAILY_BUDGET_USD) throw new BudgetExceeded("daily");
    if (s.month + estimate > config.AI_MONTHLY_BUDGET_USD) throw new BudgetExceeded("monthly");
    const [row] = (
      await tx.execute<{ id: string }>(sql`
      insert into ai_usage(provider,model,purpose,owner,job_id,status,reserved_usd)
      values(${call.provider},${call.model},${call.purpose},${call.owner ?? null},${call.jobId ?? null},'reserved',${estimate})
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
  const actual = costUsd(result.model, result.usage, {
    local: call.local,
    overridesJson: config.AI_PRICING_JSON,
  });
  const u = result.usage;
  if (reservation === null) {
    if (!call.local) throw new Error("Missing paid reservation");
    await rows(sql`
      insert into ai_usage(provider,model,purpose,owner,job_id,status,actual_usd,input_tokens,output_tokens,thought_tokens,audio_input_tokens,latency_ms,provider_request_id,settled)
      values(${call.provider},${result.modelVersion ?? result.model},${call.purpose},${call.owner ?? null},${call.jobId ?? null},'settled',${actual},
             ${u.inputTokens},${u.outputTokens},${u.thoughtTokens},${u.audioInputTokens},${result.latencyMs},${result.providerRequestId},now())`);
    return actual;
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(55001)`);
    await rows(
      sql`
    update ai_usage set status='settled', model=${result.modelVersion ?? result.model}, actual_usd=${actual},
      input_tokens=${u.inputTokens}, output_tokens=${u.outputTokens}, thought_tokens=${u.thoughtTokens},
      audio_input_tokens=${u.audioInputTokens}, latency_ms=${result.latencyMs}, provider_request_id=${result.providerRequestId}, settled=now()
    where id=${reservation} and status='reserved' and provider=${call.provider} and purpose=${call.purpose}`,
      tx,
    );
  });
  return actual;
}

/** A call that failed: release the reservation if nothing was billed, keep it as uncertain otherwise. */
export async function fail(reservation: number | null, error: ProviderError | Error) {
  if (reservation === null) return;
  const uncertain = "outcomeUnknown" in error && error.outcomeUnknown;
  await rows(
    sql`update ai_usage set status=${uncertain ? "uncertain" : "released"}, error=${error.message.slice(0, 500)}, settled=now() where id=${reservation} and status='reserved'`,
  );
}
