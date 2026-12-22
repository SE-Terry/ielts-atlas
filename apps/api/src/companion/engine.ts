import { type AIProvider, type Capabilities, type GenerateRequest, generateStructured, metered, ProviderError } from "../../../../packages/ai";
import type { Semaphore } from "../../../../packages/ai/gateway";
import type { z } from "zod";
import { config, providers } from "./config";

/**
 * How the tutor reaches the shared AI gateway. The companion decides what to ask and who may see it;
 * packages/ai decides who answers (`decide`) and checks, prices, records and limits every dispatch
 * (`metered`): there is no second gateway and no second budget here.
 */
export type EngineHooks = {
  signal: AbortSignal;
  onStage: (stage: "starting_model" | "generating") => void;
  /** Asked before every dispatch, a repair included: may this still be sent? Throws when not. */
  authorize: () => Promise<void>;
};
export type EngineAnswer<T> = { value: T; provider: string; model: string };
export interface TutorEngine {
  readonly id: "gemini" | "local";
  readonly external: boolean;
  readonly capabilities: Capabilities;
  answer<T>(owner: string, request: Pick<GenerateRequest, "system" | "messages">, schema: z.ZodType<T>, hooks: EngineHooks): Promise<EngineAnswer<T>>;
}

/** Test databases only: scripted providers answer at once, so waiting, stopping and reconnecting need a delay to be tested. */
const delayed = (provider: AIProvider): AIProvider => ({
  id: provider.id,
  defaultModel: provider.defaultModel,
  capabilities: (m) => provider.capabilities(m),
  healthCheck: () => provider.healthCheck(),
  listModels: () => provider.listModels(),
  async generate(request) {
    const until = Date.now() + Number(process.env.COMPANION_SCRIPT_MS ?? 0);
    while (Date.now() < until) {
      if (request.signal?.aborted) throw new ProviderError(provider.id, "cancelled", "Request cancelled");
      await new Promise((r) => setTimeout(r, 20));
    }
    return provider.generate(request);
  },
});

function engine(entry: { provider: AIProvider; limiter: Semaphore }, external: boolean): TutorEngine {
  const source = config.AI_TEST_PROVIDERS === "scripted" ? delayed(entry.provider) : entry.provider;
  return {
    id: external ? "gemini" : "local",
    external,
    capabilities: entry.provider.capabilities(),
    async answer(owner, request, schema, hooks) {
      const gateway = metered(config, source, entry.limiter, { purpose: "tutor", owner, jobId: null, authorize: hooks.authorize });
      const r = await generateStructured(
        gateway,
        // One repair, and a limit on the wait. The local limit includes loading the model, which took up to six minutes.
        { ...request, purpose: "tutor", maxOutputTokens: external ? 2000 : 900, timeoutMs: external ? 60_000 : 900_000, model: external ? config.GEMINI_FAST_MODEL : config.LOCAL_AI_MODEL, signal: hooks.signal, onStage: hooks.onStage },
        schema,
        1,
      );
      return { value: r.value, provider: entry.provider.id, model: r.model };
    },
  };
}

export const engines = {
  cloud: providers.gemini ? engine(providers.gemini, true) : null,
  local: providers.local ? engine(providers.local, false) : null,
};
