import { aiConfig, type AIConfig } from "./config";
import { Semaphore } from "./gateway";
import { GeminiProvider } from "./providers/gemini";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import type { AIProvider } from "./types";
import { scriptedProviders } from "./providers/scripted";

export * from "./types";
export {decide,tutorEvents} from "./routing";
export {retrieveTutor} from "./tutor";
export * from "./config";
export * from "./structured";
export * from "./pricing";
export * from "./gateway";
export { BudgetExceeded, geminiPause, spending } from "./budget";
export { AUDIO_CONSENT_VERSION, type AIFeature, aiAccess, CLOUD_CONSENT_VERSION, WRITING_CONSENTS } from "./access";
export { embeddingOptions, indexEmbeddings } from "./embeddings";
export { GeminiProvider } from "./providers/gemini";
export { OpenAICompatibleProvider } from "./providers/openai-compatible";
export { MockAIProvider } from "./providers/mock";

export type Providers = {
  gemini: { provider: AIProvider; limiter: Semaphore } | null;
  local: { provider: AIProvider; limiter: Semaphore } | null;
};

/** Providers enabled by configuration. Gemini also needs its key; without it, it is simply absent. */
export function createProviders(config: AIConfig = aiConfig()): Providers {
  if (config.AI_TEST_PROVIDERS === "scripted") {
    const db = new URL(String(process.env.DATABASE_URL)).pathname;
    if (!/^\/atlas_(e2e|test_)/.test(db)) throw new Error("Scripted AI providers are only allowed against a test database");
    const s = scriptedProviders();
    return { gemini: { provider: s.gemini, limiter: new Semaphore(2) }, local: { provider: s.local, limiter: new Semaphore(1) } };
  }
  const gemini =
    config.AI_ENABLED && config.GEMINI_ENABLED && config.GEMINI_API_KEY
      ? {
          provider: new GeminiProvider({
            apiKey: config.GEMINI_API_KEY,
            baseUrl: config.GEMINI_BASE_URL,
            apiRevision: config.GEMINI_API_REVISION,
            defaultModel: config.GEMINI_ASSESSMENT_MODEL,
            timeoutMs: config.GEMINI_TIMEOUT_MS,
            thinkingLevel: config.GEMINI_THINKING_LEVEL,
          }),
          limiter: new Semaphore(Math.max(1, config.GEMINI_MAX_CONCURRENT_REQUESTS)),
        }
      : null;
  const local =
    config.AI_ENABLED && config.LOCAL_AI_ENABLED
      ? {
          provider: new OpenAICompatibleProvider({
            baseUrl: config.LOCAL_AI_BASE_URL,
            defaultModel: config.LOCAL_AI_MODEL,
            timeoutMs: config.LOCAL_AI_TIMEOUT_MS,
            extraBody: config.LOCAL_AI_EXTRA_BODY,
            grammar: config.LOCAL_AI_GRAMMAR,
            imageModels: config.LOCAL_AI_IMAGE_MODELS,
          }),
          limiter: new Semaphore(Math.max(1, config.LOCAL_AI_MAX_CONCURRENT_REQUESTS)),
        }
      : null;
  return { gemini, local };
}
