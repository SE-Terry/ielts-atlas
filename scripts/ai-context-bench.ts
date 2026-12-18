// Context-size benchmark for the local assessment model (Phase 5.1).
// Runs the five fixed workloads (scripts/lib/bench-workloads.ts) against ONE llama-server started
// by scripts/bench-llama.sh, so every configuration sees identical prompts.
//
// Usage: DATABASE_URL=<isolated db with knowledge_chunks> node --env-file=.env --import tsx \
//   scripts/ai-context-bench.ts <label> <ctx> <mode: raw|full|both> [workloadIds,comma] [baseUrl=http://127.0.0.1:5999]
//
// raw : exact prompt size (model template + tokenizer), template overhead, then one /completion
//       with 256 generated tokens: server-measured prompt processing (≈ time to first token) and
//       generation throughput.
// full: the real structured review (same schema, output budget and validation as the worker).
// Local only, no paid calls. Appends JSON lines to /mnt/data/ielts-atlas/benchmarks/context.jsonl.
import { appendFileSync } from "node:fs";
import { aiConfig } from "../packages/ai/config";
import { officialRubric, rubricRef, rubricText } from "../packages/ai/assessment/registry";
import { fitLocal } from "../packages/ai/assessment/service";
import { speakingMessages, speakingReview, validateSpeaking, type SpeakingContext } from "../packages/ai/assessment/speaking";
import { type OutputStyle, reviewMessages, reviewSchema, validateReview, WRITING_PROMPT_VERSION, type WritingContext } from "../packages/ai/assessment/writing";
import { OpenAICompatibleProvider } from "../packages/ai/providers/openai-compatible";
import { searchProfile } from "../packages/ai/retrieval";
import { measureText } from "./lib/bench-measure";
import { generateStructured, jsonSchemaOf } from "../packages/ai/structured";
import { pool } from "../packages/database";
import { BENCH_WORKLOADS, type BenchWorkload } from "./lib/bench-workloads";

const [label, ctxArg, mode = "both", only, base = "http://127.0.0.1:5999"] = process.argv.slice(2);
if (!label || !ctxArg) throw new Error("usage: ai-context-bench.ts <label> <ctx> <raw|full|both> [ids] [baseUrl]");
const out = process.env.BENCH_OUT ?? "/mnt/data/ielts-atlas/benchmarks/context.jsonl";
const ctxTokens = Number(ctxArg);
const config = { ...aiConfig(), LOCAL_AI_CONTEXT_TOKENS: ctxTokens };
const model = process.env.BENCH_MODEL ?? "qwen4-35b-a3b";
const outputBudget = Number(process.env.BENCH_OUTPUT_TOKENS ?? 0);
const style = (process.env.BENCH_STYLE ?? "standard") as OutputStyle;

async function post(path: string, body: unknown) {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(1_800_000) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<Record<string, unknown>>;
}
type Msg = Parameters<OpenAICompatibleProvider["countTokens"]>[1];
const toChat = (system: string, messages: Msg) => [
  { role: "system", content: system },
  ...messages.map((m) => ({ role: m.role, content: m.parts.map((p) => (p.kind === "text" ? p.text : "")).join("\n") })),
];
async function templated(system: string, messages: Msg) {
  const { prompt } = (await post("/apply-template", { messages: toChat(system, messages), chat_template_kwargs: { enable_thinking: false } })) as { prompt: string };
  return prompt;
}
async function tokens(text: string, special = true) {
  return ((await post("/tokenize", { content: text, add_special: false, parse_special: special })) as { tokens: unknown[] }).tokens.length;
}
const counter = async (system: string, messages: Msg) => tokens(await templated(system, messages));

async function prepare(w: BenchWorkload) {
  if (w.kind === "writing") {
    const taskKey = w.task === 1 ? "task1" : "task2";
    const query = `${w.question} ${w.response.slice(0, 600)}`;
    const scope = { skill: "writing", task: taskKey, module: w.module, external: false, excludeRecords: [] as string[] };
    const local = [...(await searchProfile("assessment_examples", query, scope, 2)), ...(await searchProfile("assessment_feedback", query, scope, 1))];
    const rubric = await officialRubric({ skill: "writing", task: w.task, module: w.module });
    const ctx: WritingContext = {
      rubricVersion: rubric.id,
      rubric: { ...rubricRef(rubric), text: rubricText(rubric) },
      promptVersion: WRITING_PROMPT_VERSION,
      task: { module: w.module, task: w.task },
      question: w.question,
      response: w.response,
      words: w.response.split(/\s+/).filter(Boolean).length,
      visual: w.task === 1 && w.module === "Academic" ? { asset: "bench", mime: "image/png", cloudEligible: false } : null,
      references: { cloud: [], local },
      referenceDifferences: [],
      excludedRecords: [],
    };
    const max = outputBudget || 3000;
    const fitted = await fitLocal(config, ctx, max, (c) => reviewMessages(c, "local", undefined, style), jsonSchemaOf(reviewSchema(style)), counter);
    return { ...fitted, max, run: async (p: OpenAICompatibleProvider) => {
      const r = await generateStructured(p, { purpose: "benchmark", system: fitted.system, messages: fitted.messages, maxOutputTokens: max }, reviewSchema(style), 1);
      const v = validateReview(ctx, r.value);
      return { r, bands: v.criteria.map((c) => c.band), band: v.estimatedTaskBand, quotes: v.annotations.length, rejectedQuotes: v.rejectedQuotes.length, output: r.value };
    } };
  }
  const rubric = await officialRubric({ skill: "speaking" });
  const ctx: SpeakingContext = {
    rubricVersion: rubric.id,
    rubric: { ...rubricRef(rubric), text: rubricText(rubric) },
    promptVersion: "bench",
    scope: "single_answer",
    part: w.part,
    question: w.question,
    recordingId: "bench",
    durationSeconds: w.durationSeconds,
    transcript: w.transcript,
    measurements: measureText(w.transcript, w.durationSeconds),
    references: { cloud: [], local: [] },
  };
  const max = outputBudget || 2500;
  const fitted = await fitLocal(config, ctx, max, (c) => speakingMessages(c, "local"), jsonSchemaOf(speakingReview), counter);
  return { ...fitted, max, run: async (p: OpenAICompatibleProvider) => {
    const r = await generateStructured(p, { purpose: "benchmark", system: fitted.system, messages: fitted.messages, maxOutputTokens: max }, speakingReview, 1);
    const v = validateSpeaking(ctx, r.value, false);
    return { r, bands: v.criteria.map((c) => c.band), band: v.practiceBand, quotes: v.criteria.reduce((n, c) => n + c.evidence.length, 0), rejectedQuotes: v.unverifiedQuotes, output: r.value };
  } };
}

const grammar = process.env.BENCH_GRAMMAR !== "off";
const provider = new OpenAICompatibleProvider({ baseUrl: `${base}/v1`, defaultModel: model, timeoutMs: 1_800_000, extraBody: { chat_template_kwargs: { enable_thinking: false } }, grammar });
const workloads = BENCH_WORKLOADS.filter((w) => !only || only.split(",").includes(w.id));
for (const w of workloads) {
  const base_ = { at: new Date().toISOString(), label, ctx: ctxTokens, workload: w.id, style: w.kind === "writing" ? style : "standard", grammar };
  let p: Awaited<ReturnType<typeof prepare>>;
  try {
    p = await prepare(w);
  } catch (e) {
    const rec = { ...base_, phase: "fit", ok: false, error: String(e).slice(0, 300) };
    appendFileSync(out, `${JSON.stringify(rec)}\n`);
    console.log(JSON.stringify(rec));
    continue;
  }
  const prompt = await templated(p.system, p.messages);
  const contentTokens = await tokens([p.system, ...p.messages.flatMap((m) => m.parts.map((x) => (x.kind === "text" ? x.text : "")))].join("\n"), false);
  const sizes = { promptTokens: p.promptTokens, templateOverheadTokens: p.promptTokens - contentTokens, referencesUsed: p.referencesUsed, outputBudget: p.max, maxGenerationCapacity: ctxTokens - p.promptTokens };
  if (mode === "raw" || mode === "both") {
    const t0 = performance.now();
    // BENCH_RAW_GRAMMAR=on: the same 256 tokens under the review's JSON schema grammar.
    const schema = process.env.BENCH_RAW_GRAMMAR === "on" ? { json_schema: jsonSchemaOf(w.kind === "writing" ? reviewSchema(style) : speakingReview) } : {};
    const r = (await post("/completion", { prompt, n_predict: 256, temperature: 0, cache_prompt: false, ...(schema.json_schema ? {} : { ignore_eos: true }), ...schema })) as { timings: Record<string, number> };
    const rec = { ...base_, phase: "raw", rawGrammar: Boolean(schema.json_schema), ok: true, ...sizes, wallMs: Math.round(performance.now() - t0), promptMs: Math.round(r.timings.prompt_ms), promptTokPerS: +r.timings.prompt_per_second.toFixed(1), genTokens: r.timings.predicted_n, genTokPerS: +r.timings.predicted_per_second.toFixed(2) };
    appendFileSync(out, `${JSON.stringify(rec)}\n`);
    console.log(JSON.stringify(rec));
  }
  if (mode === "full" || mode === "both") {
    const t0 = performance.now();
    try {
      const x = await p.run(provider);
      const rec = { ...base_, phase: "full", ok: true, ...sizes, ms: Math.round(performance.now() - t0), repairs: x.r.repairs, inputTokens: x.r.usage.inputTokens, outputTokens: x.r.usage.outputTokens, outputChars: JSON.stringify(x.output).length, ...measureOutput(x.output), band: x.band, bands: x.bands, evidenceItems: x.quotes, rejectedQuotes: x.rejectedQuotes };
      appendFileSync(out, `${JSON.stringify(rec)}\n`);
      if (process.env.BENCH_DETAIL) appendFileSync(process.env.BENCH_DETAIL, `${JSON.stringify({ label, ctx: ctxTokens, workload: w.id, output: x.output })}\n`);
      console.log(JSON.stringify(rec));
    } catch (e) {
      const rec = { ...base_, phase: "full", ok: false, ...sizes, ms: Math.round(performance.now() - t0), error: String(e).slice(0, 300) };
      appendFileSync(out, `${JSON.stringify(rec)}\n`);
      console.log(JSON.stringify(rec));
    }
  }
}
await pool.end();

/** Where the generated characters go, by top-level field (to find redundant output). */
function measureOutput(o: unknown) {
  const fields: Record<string, number> = {};
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) fields[k] = JSON.stringify(v).length;
  return { outputFieldChars: fields };
}
