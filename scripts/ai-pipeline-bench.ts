// Benchmark the real Writing review (rubric context, compact schema, validation) on the local model,
// or on Gemini when the model name starts with "gemini" (needs .env.ai; cloud-eligible references only; paid).
// Usage: DATABASE_URL=<db with knowledge_chunks> node --env-file=.env --import tsx scripts/ai-pipeline-bench.ts <label> [extraBodyJson]
// Uses a synthetic essay; never touches learner data. Appends one JSON line per run to the output file.
import { appendFileSync } from "node:fs";
import { OpenAICompatibleProvider } from "../packages/ai/providers/openai-compatible";
import { GeminiProvider } from "../packages/ai/providers/gemini";
import { aiConfig } from "../packages/ai/config";
import { costUsd } from "../packages/ai/pricing";
import { generateStructured } from "../packages/ai/structured";
import { search } from "../packages/ai/retrieval";
import { reviewMessages, validateReview, writingReview, type WritingContext } from "../packages/ai/assessment/writing";
import { pool } from "../packages/database";
import { officialRubric, rubricRef, rubricText } from "../packages/ai/assessment/registry";
import { fitLocal } from "../packages/ai/assessment/service";
import { jsonSchemaOf } from "../packages/ai/structured";

const [label, extra, model = "qwen4-35b-a3b", out = "/mnt/data/ielts-atlas/benchmarks/pipeline.jsonl"] = process.argv.slice(2);
const essay = `Some people believe that governments should spend money on public transport rather than building new roads. In my opinion, investing in public transport is the better choice, although roads remain necessary in some areas.

Firstly, public transport can carry far more people than private cars. A single train can move hundreds of commuters, which reduces traffic jams in big cities. For example, after Hanoi opened its first metro line, many office workers stopped driving to work. Moreover, buses and trains produce less pollution per passenger, so cities that invest in them often have cleaner air.

On the other hand, there are places where new roads are essential. Rural areas often has few passengers, so a bus service would be expensive and rarely used. In addition, goods are usually delivered by lorries, and without good roads the economy could suffer. Therefore governments cannot stop building roads completely.

However, I think the advantages of public transport outweight these problems. Roads quickly fill with new cars, so building more of them only solves congestion for a short time. Public transport also helps people who cannot drive, such as elderly people and students, to travel independently.

In conclusion, while roads are still needed for rural communities and trade, governments should spend most of their transport budget on public transport because it reduces congestion and pollution and serves more citizens.`;
const question = "Some people think governments should spend money on public transport rather than on building new roads. To what extent do you agree or disagree?";
const cloudModel = model.startsWith("gemini");
// Same optional references as the worker (prepareWriting): examples and key-criteria guides only.
const refs = async (external: boolean) =>
  search(`${question} ${essay.slice(0, 600)}`, { skill: "writing", task: "task2", module: "Academic", kinds: ["examiner_script", "key_criteria"], external }, 3);
const local = cloudModel ? [] : await refs(false);
const cloud = cloudModel ? await refs(true) : [];
const rubric = await officialRubric({ skill: "writing", task: 2, module: "Academic" });
const ctx: WritingContext = {
  rubricVersion: rubric.id,
  rubric: { ...rubricRef(rubric), text: rubricText(rubric) },
  promptVersion: "bench",
  task: { module: "Academic", task: 2 },
  question,
  response: essay,
  words: essay.split(/\s+/).length,
  visual: null,
  references: { cloud, local },
  referenceDifferences: [],
  excludedRecords: [],
};
const c = aiConfig();
const provider = cloudModel
  ? new GeminiProvider({ apiKey: String(c.GEMINI_API_KEY), baseUrl: c.GEMINI_BASE_URL, apiRevision: c.GEMINI_API_REVISION, defaultModel: model, timeoutMs: c.GEMINI_TIMEOUT_MS, thinkingLevel: c.GEMINI_THINKING_LEVEL })
  : new OpenAICompatibleProvider({ baseUrl: "http://127.0.0.1:11434/v1", defaultModel: model, timeoutMs: 1_800_000, extraBody: extra ? JSON.parse(extra) : undefined });
// The local path uses the worker's own context fitting (same budget and answer limit).
// Answer reservation: 3,000 without thinking; set BENCH_LOCAL_MAX higher when thinking is on.
const localMax = Number(process.env.BENCH_LOCAL_MAX ?? 3000);
const fitted = cloudModel ? null : await fitLocal(c, ctx, localMax, (x) => reviewMessages(x, "local"), jsonSchemaOf(writingReview), (s, m) => (provider as OpenAICompatibleProvider).countTokens(s, m));
const { system, messages } = fitted ?? reviewMessages(ctx, "gemini");
const start = performance.now();
let record: Record<string, unknown>;
let detail: unknown = null;
try {
  const r = await generateStructured(provider, { purpose: "benchmark", system, messages, maxOutputTokens: cloudModel ? 12_000 : localMax }, writingReview, 1);
  const v = validateReview(ctx, r.value);
  detail = v;
  record = { label, model, ok: true, ms: Math.round(performance.now() - start), repairs: r.repairs, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, thoughtTokens: r.usage.thoughtTokens, costUsd: costUsd(r.model, r.usage, { local: !cloudModel }), band: v.estimatedTaskBand, bands: v.criteria.map((c) => c.band), annotations: v.annotations.length, rejectedQuotes: v.rejectedQuotes.length };
} catch (e) {
  record = { label, model, ok: false, ms: Math.round(performance.now() - start), error: String(e).slice(0, 300) };
}
appendFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), referenceChunks: local.length, referencesUsed: fitted?.referencesUsed ?? cloud.length, promptTokensCounted: fitted?.promptTokens ?? null, exactCount: fitted?.exactCount ?? null, ...record })}\n`);
console.log(JSON.stringify(record));
if (detail && process.env.BENCH_DETAIL) appendFileSync(process.env.BENCH_DETAIL, `${JSON.stringify({ label, model, review: detail })}\n`);
await pool.end();
