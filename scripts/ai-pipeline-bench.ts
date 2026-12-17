// Benchmark the real Writing review (rubric context, compact schema, validation) on the local model.
// Usage: DATABASE_URL=<db with knowledge_chunks> node --env-file=.env --import tsx scripts/ai-pipeline-bench.ts <label> [extraBodyJson]
// Uses a synthetic essay; never touches learner data. Appends one JSON line per run to the output file.
import { appendFileSync } from "node:fs";
import { OpenAICompatibleProvider } from "../packages/ai/providers/openai-compatible";
import { generateStructured } from "../packages/ai/structured";
import { rubricChunks, search } from "../packages/ai/retrieval";
import { reviewMessages, validateReview, writingReview, type WritingContext } from "../packages/ai/assessment/writing";
import { pool } from "../packages/database";

const [label, extra, model = "qwen4-35b-a3b", out = "/mnt/data/ielts-atlas/benchmarks/pipeline.jsonl"] = process.argv.slice(2);
const essay = `Some people believe that governments should spend money on public transport rather than building new roads. In my opinion, investing in public transport is the better choice, although roads remain necessary in some areas.

Firstly, public transport can carry far more people than private cars. A single train can move hundreds of commuters, which reduces traffic jams in big cities. For example, after Hanoi opened its first metro line, many office workers stopped driving to work. Moreover, buses and trains produce less pollution per passenger, so cities that invest in them often have cleaner air.

On the other hand, there are places where new roads are essential. Rural areas often has few passengers, so a bus service would be expensive and rarely used. In addition, goods are usually delivered by lorries, and without good roads the economy could suffer. Therefore governments cannot stop building roads completely.

However, I think the advantages of public transport outweight these problems. Roads quickly fill with new cars, so building more of them only solves congestion for a short time. Public transport also helps people who cannot drive, such as elderly people and students, to travel independently.

In conclusion, while roads are still needed for rural communities and trade, governments should spend most of their transport budget on public transport because it reduces congestion and pollution and serves more citizens.`;
const question = "Some people think governments should spend money on public transport rather than on building new roads. To what extent do you agree or disagree?";
const local = [...(await rubricChunks("writing", "task2", false)), ...(await search(`${question} ${essay.slice(0, 600)}`, { skill: "writing", task: "task2", kinds: ["examiner_script", "key_criteria", "phrase"], external: false }, 4))];
const ctx: WritingContext = {
  rubricVersion: "bench",
  promptVersion: "bench",
  task: { module: "Academic", task: 2 },
  question,
  response: essay,
  words: essay.split(/\s+/).length,
  visual: null,
  references: { cloud: [], local },
  referenceDifferences: [],
  excludedRecords: [],
};
const provider = new OpenAICompatibleProvider({ baseUrl: "http://127.0.0.1:11434/v1", defaultModel: model, timeoutMs: 1_800_000, extraBody: extra ? JSON.parse(extra) : undefined });
const { system, messages } = reviewMessages(ctx, "local");
const start = performance.now();
let record: Record<string, unknown>;
try {
  const r = await generateStructured(provider, { purpose: "benchmark", system, messages, maxOutputTokens: 5000 }, writingReview, 1);
  const v = validateReview(ctx, r.value);
  record = { label, model, ok: true, ms: Math.round(performance.now() - start), repairs: r.repairs, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, band: v.estimatedTaskBand, bands: v.criteria.map((c) => c.band), annotations: v.annotations.length, rejectedQuotes: v.rejectedQuotes.length };
} catch (e) {
  record = { label, model, ok: false, ms: Math.round(performance.now() - start), error: String(e).slice(0, 300) };
}
appendFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), referenceChunks: local.length, ...record })}\n`);
console.log(JSON.stringify(record));
await pool.end();
