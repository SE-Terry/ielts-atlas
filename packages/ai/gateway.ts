import { localSlot } from "./workload";
import { log } from "../database";
import { BudgetExceeded, fail, reserve, settle } from "./budget";
import type { AIConfig } from "./config";
import { audioTokens, priceFor, roughTokens } from "./pricing";
import { ProviderError, type AIProvider, type GenerateRequest, type GenerateResult } from "./types";

/** Counting semaphore: at most `limit` calls in flight per provider in this process. */
export class Semaphore {
  private active = 0;
  private waiting: (() => void)[] = [];
  constructor(private readonly limit: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) await new Promise<void>((r) => this.waiting.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}

/** Upper bound for a paid call: all input at the input rate, the full output allowance (thinking included) at the output rate. */
export function estimateUsd(config: AIConfig, model: string, request: GenerateRequest) {
  const price = priceFor(model, new Date(), config.AI_PRICING_JSON) ?? { input: 4, output: 20 };
  let input = roughTokens(request.system);
  for (const m of request.messages)
    for (const p of m.parts)
      if (p.kind === "text") input += roughTokens(p.text);
      // Audio: 32 tokens per second; compressed speech is at least ~8 kB/s, so bytes/250 over-estimates safely.
      else if (p.kind === "audio")
        input += Math.max(audioTokens(p.data.length / 8000), Math.ceil(p.data.length / 250));
      else input += 1500;
  return (
    (input * Math.max(price.input, price.audioInput ?? 0) + request.maxOutputTokens * price.output) /
    1_000_000
  );
}

export type CallContext = {
  purpose: GenerateRequest["purpose"];
  owner?: string | null;
  jobId?: string | null;
  authorize?: () => Promise<void>;
};

/**
 * Wrap a provider so every underlying call (including structured-output repairs) is
 * budget-checked, recorded in ai_usage and limited in concurrency.
 */
export function metered(
  config: AIConfig,
  provider: AIProvider,
  limiter: Semaphore,
  ctx: CallContext,
): AIProvider {
  return {
    id: provider.id,
    defaultModel: provider.defaultModel,
    capabilities: (m) => provider.capabilities(m),
    healthCheck: () => provider.healthCheck(),
    listModels: () => provider.listModels(),
    async generate(request: GenerateRequest): Promise<GenerateResult> {
      const model = request.model ?? provider.defaultModel;
      const caps = provider.capabilities(model);
      const external = caps.external;
      if (
        external !== provider.capabilities().external ||
        request.messages.some((m) =>
          m.parts.some((p) => (p.kind === "image" && !caps.image) || (p.kind === "audio" && !caps.audio)),
        )
      )
        throw new ProviderError(provider.id, "unsupported", "Unsupported modality or route");
      const invoke = async () => {
        request.signal?.throwIfAborted();
        await ctx.authorize?.();
        const reservation = external
          ? await reserve(config, {
              provider: provider.id,
              model,
              purpose: ctx.purpose,
              owner: ctx.owner,
              jobId: ctx.jobId,
              estimatedUsd: estimateUsd(config, model, request),
            })
          : null;
        let dispatched = false;
        try {
          request.signal?.throwIfAborted();
          dispatched = true;
          const result = await provider.generate(request);
          const settling = performance.now();
          const usd = await settle(
            config,
            reservation,
            {
              provider: provider.id,
              purpose: ctx.purpose,
              owner: ctx.owner,
              jobId: ctx.jobId,
              local: !external,
            },
            result,
          );
          log.info({
            event: "ai-call",
            provider: provider.id,
            model: result.modelVersion,
            purpose: ctx.purpose,
            job: ctx.jobId,
            ms: result.latencyMs,
            firstContentMs: result.firstContentMs,
            settleMs: Math.round(performance.now() - settling),
            in: result.usage.inputTokens,
            out: result.usage.outputTokens,
            usd,
          });
          return result;
        } catch (e) {
          if (!(e instanceof BudgetExceeded))
            await fail(
              reservation,
              dispatched && (!(e instanceof ProviderError) || e.kind === "cancelled")
                ? new ProviderError(provider.id, "server", "Dispatch outcome unknown", {
                    outcomeUnknown: true,
                  })
                : (e as Error),
            );
          log.warn({
            event: "ai-call-failed",
            provider: provider.id,
            model,
            purpose: ctx.purpose,
            job: ctx.jobId,
            error: e instanceof ProviderError ? e.kind : "unknown",
          });
          throw e;
        }
      };
      return limiter.run(() => (external ? invoke() : localSlot(ctx.purpose, invoke, request.signal)));
    },
  };
}
