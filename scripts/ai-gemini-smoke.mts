// One small real Gemini request (cheapest model, ~300 output tokens max) to verify the key and the Interactions API.
// Run: node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-gemini-smoke.mts
import { z } from "zod";
import { aiConfig, costUsd, GeminiProvider, generateStructured } from "../packages/ai";
const c = aiConfig();
const g = new GeminiProvider({ apiKey: String(c.GEMINI_API_KEY), baseUrl: c.GEMINI_BASE_URL, apiRevision: c.GEMINI_API_REVISION, defaultModel: c.GEMINI_FAST_MODEL, timeoutMs: 60_000, thinkingLevel: "low" });
const t0 = Date.now();
try {
  console.log("health:", JSON.stringify(await g.healthCheck()));
  const r = await generateStructured(g, {
    purpose: "smoke-test", model: c.GEMINI_FAST_MODEL, maxOutputTokens: 300,
    system: "Reply with JSON only.",
    messages: [{ role: "user", parts: [{ kind: "text", text: 'Give the IELTS Writing criterion names for Task 2 as {"criteria":[...]}' }] }],
  }, z.object({ criteria: z.array(z.string()).min(4).max(4) }), 0);
  console.log("ok model:", r.model, r.modelVersion ?? "");
  console.log("answer:", JSON.stringify(r.value));
  console.log("usage:", JSON.stringify(r.usage), "cost USD:", costUsd(r.model, r.usage).toFixed(6), "ms:", Date.now() - t0);
} catch (e) {
  const err = e as { kind?: string; message?: string };
  console.log("FAILED kind:", err.kind, "message:", err.message);
}
