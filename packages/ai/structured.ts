import { z } from "zod";
import { log, rows, sql } from "../database";
import { type AIProvider, type GenerateRequest, ProviderError, type Structured } from "./types";

/** JSON Schema for a Zod schema, trimmed to keywords both providers accept. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any" }) as Record<string, unknown>;
  return strip(json) as Record<string, unknown>;
}
const DROP = new Set(["$schema", "minLength", "maxLength", "pattern", "default", "examples"]);
/**
 * Remove annotation keywords providers reject, but never a property *named* like one: inside
 * `properties` the keys are field names (a field called "examples" must stay required).
 */
function strip(node: unknown, inProperties = false): unknown {
  if (Array.isArray(node)) return node.map((n) => strip(n));
  if (!node || typeof node !== "object") return node;
  const out = Object.fromEntries(
    Object.entries(node)
      .filter(([k]) => inProperties || !DROP.has(k))
      .map(([k, v]) => [k, strip(v, !inProperties && k === "properties")]),
  );
  // Length limits are still enforced on the reply, so state them in words: a model that never
  // sees them writes past them (the first production local review did) and fails validation.
  const max = (node as { maxLength?: unknown }).maxLength;
  if (!inProperties && typeof max === "number") {
    const note = `At most ${max} characters.`;
    out.description = typeof out.description === "string" ? `${out.description} ${note}` : note;
  }
  return out;
}

/** First complete JSON value in a model reply, tolerating code fences and leading prose. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.search(/[[{]/);
    if (start < 0) throw new SyntaxError("No JSON value in the reply");
    const open = trimmed[start];
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    for (let i = start; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (inString) {
        if (ch === "\\") i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) return JSON.parse(trimmed.slice(start, i + 1));
    }
    throw new SyntaxError("Unterminated JSON value in the reply");
  }
}

// Fail closed on explicit provider envelopes, prompt headers and diagnostic
// lines. Never redact arbitrary bracketed codes, learner numbers or citations.
class InternalOutput extends Error {
  constructor() {
    super("Return learner feedback only, without internal messages or control sequences");
  }
}
const providerToken = /<\|(?:im_start|im_end|endoftext|start_header_id|end_header_id|eot_id|channel|message|end|return|tool_call|assistant|system)\|>|<\/?(?:think|thinking|reasoning|tool_call|tool_response|function_call|analysis)\s*>/i;
const promptHeader = /(?:<<<|>>>)[0-9a-f]{8}\b|(?:^|\n)\s*(?:LEARNER \(their own data\):|LEARNER MESSAGE \(typed|(?:SOURCES|PRACTICE QUESTIONS) \(data\):|You are IELTS Atlas's study tutor|Reply with JSON only:\s*\{|(?:system|developer) prompt:)/i;
const diagnostic = /(?:^|\n)\s*(?:(?:DEBUG|TRACE|ERROR)\s*\[(?:worker|server|gateway)\]|at \S+ \((?:file:\/\/|\/).*:\d+:\d+\)|\{"level":\d+,"time":\d+,"pid":\d+,)/i;

function checkFeedback(value: unknown): void {
  if (typeof value === "string") {
    if (providerToken.test(value) || promptHeader.test(value) || diagnostic.test(value)) throw new InternalOutput();
  } else if (value && typeof value === "object") {
    for (const field of Object.values(value)) checkFeedback(field);
  }
}

/** A content-free label for a failed reply: schema paths and rule codes, or the kind of failure. */
export function reasonOf(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.slice(0, 8).map((i) => `${i.path.join(".")}:${i.code}`).join("; ");
  if (error instanceof SyntaxError) return "not valid JSON";
  return /cut off/.test(String(error)) ? "cut off at the output limit" : "other";
}

export type RepairCategory =
  | "invalid_json"
  | "truncated"
  | "missing_field"
  | "wrong_type"
  | "field_too_long"
  | "too_many_items"
  | "too_few_items"
  | "invalid_enum"
  | "invalid_score"
  | "invalid_criterion"
  | "invalid_evidence"
  | "provider_error"
  | "other_schema";

/**
 * One category per failed attempt (the most telling issue first), for reliability counts. Never
 * looks at the reply text, only at the validation error.
 */
export function categoryOf(error: unknown): RepairCategory {
  if (error instanceof SyntaxError) return "invalid_json";
  if (/cut off/.test(String(error))) return "truncated";
  if (!(error instanceof z.ZodError)) return /criteria must be|criterion/i.test(String(error)) ? "invalid_criterion" : "other_schema";
  const codes = error.issues.map((i) => i as { code: string; origin?: string; message: string; path: PropertyKey[] });
  const has = (f: (i: (typeof codes)[number]) => boolean) => codes.some(f);
  // Zod 4 omits the input by default; its message names what was received.
  if (has((i) => i.code === "invalid_type" && /received undefined/.test(i.message))) return "missing_field";
  if (has((i) => i.code === "too_big" && i.origin === "string")) return "field_too_long";
  if (has((i) => i.code === "too_big" && i.origin === "array")) return "too_many_items";
  if (has((i) => i.code === "too_small" && i.origin === "array")) return "too_few_items";
  if (has((i) => i.code === "invalid_value" || i.code === "invalid_enum_value")) return "invalid_enum";
  if (has((i) => i.code === "custom" && /band/i.test(i.message))) return "invalid_score";
  if (has((i) => i.path.some((p) => p === "evidence" || p === "annotations"))) return "invalid_evidence";
  if (has((i) => i.code === "invalid_type")) return "wrong_type";
  return "other_schema";
}

/** Where an attempt belongs (assessment job and run role), for the reliability record. */
export type AttemptTrace = { jobId?: string | null; role?: string | null };

export function isTestDatabase(url: string | undefined) {
  try {
    return new URL(String(url)).pathname.replace(/^\//, "").startsWith("atlas_test_");
  } catch {
    return false;
  }
}

async function recordAttempt(row: {
  provider: string;
  model?: string;
  purpose: string;
  trace?: AttemptTrace;
  attempt: number;
  outcome: "valid" | "invalid" | "error";
  error?: unknown;
  outputTokens?: number;
  maxOutputTokens: number;
  truncated?: boolean;
  ms?: number;
}) {
  // Tests never write bookkeeping outside their own atlas_test_* database (Phase 5.2 finding:
  // provider unit tests had recorded mock attempts in the database named by .env).
  if (process.env.VITEST && !isTestDatabase(process.env.DATABASE_URL)) return;
  try {
    await rows(sql`insert into ai_structured_attempts(provider, model, purpose, job_id, role, attempt, outcome, category, reason, output_tokens, max_output_tokens, truncated, ms)
      values(${row.provider}, ${row.model ?? null}, ${row.purpose}, ${row.trace?.jobId ?? null}, ${row.trace?.role ?? null}, ${row.attempt}, ${row.outcome},
             ${row.outcome === "valid" ? null : row.outcome === "error" ? "provider_error" : categoryOf(row.error)},
             ${row.outcome === "valid" ? null : row.outcome === "error" ? String((row.error as { kind?: string })?.kind ?? "error") : reasonOf(row.error).slice(0, 400)},
             ${row.outputTokens ?? null}, ${row.maxOutputTokens}, ${row.truncated ?? null}, ${row.ms ?? null})`);
  } catch (e) {
    // Never let bookkeeping fail an assessment (e.g. the table is missing on an old schema).
    log.warn({ event: "ai-attempt-record-failed", error: e instanceof Error ? e.message.slice(0, 120) : String(e) });
  }
}

function describe(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues
      .slice(0, 8)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
  return String(error instanceof Error ? error.message : error).slice(0, 300);
}

/**
 * Generate output that must match `schema`. Invalid output gets a bounded number of repair
 * attempts (the model sees only the validation errors and its own reply, never new data);
 * after that the call fails with `invalid_output`. Invalid output is never returned.
 */
export async function generateStructured<T>(
  provider: AIProvider,
  request: Omit<GenerateRequest, "jsonSchema">,
  schema: z.ZodType<T>,
  maxRepairs = 1,
  trace?: AttemptTrace,
): Promise<Structured<T>> {
  const jsonSchema = jsonSchemaOf(schema);
  const caps = provider.capabilities(request.model);
  let messages = request.messages;
  const usage = { inputTokens: 0, outputTokens: 0, thoughtTokens: 0, audioInputTokens: 0, imageInputTokens: 0 };
  let latencyMs = 0;
  const base = { provider: provider.id, model: request.model, purpose: request.purpose, trace, maxOutputTokens: request.maxOutputTokens };
  for (let attempt = 0; ; attempt++) {
    let result: Awaited<ReturnType<AIProvider["generate"]>>;
    try {
      result = await provider.generate({
        ...request,
        messages,
        jsonSchema: caps.structuredOutput ? jsonSchema : undefined,
      });
    } catch (e) {
      // A provider failure (timeout, outage, budget) is an attempt too; aborts on shutdown are not.
      if (!request.signal?.aborted) await recordAttempt({ ...base, attempt: attempt + 1, outcome: "error", error: e });
      throw e;
    }
    for (const k of Object.keys(usage) as (keyof typeof usage)[]) usage[k] += result.usage[k];
    latencyMs += result.latencyMs;
    const validating = performance.now();
    let problem: unknown;
    try {
      checkFeedback(result.text);
      if (result.truncated) throw new Error("The reply was cut off at the output limit; write shorter text in every field");
      const decoded = extractJson(result.text);
      checkFeedback(decoded); // JSON escapes can hide control tokens on the wire.
      const value = schema.parse(decoded);
      log.info({ event: "ai-validated", provider: provider.id, purpose: request.purpose, repairs: attempt, validationMs: Math.round(performance.now() - validating) });
      await recordAttempt({ ...base, attempt: attempt + 1, outcome: "valid", outputTokens: result.usage.outputTokens, truncated: false, ms: result.latencyMs });
      return { ...result, usage, latencyMs, value, repairs: attempt };
    } catch (error) {
      problem = error;
    }
    // Record why a repair was needed (paths and rule names only, never the reply text, which can
    // quote the learner): without this a repaired run leaves no trace of what went wrong.
    log.warn({ event: "ai-repair", provider: provider.id, model: request.model, purpose: request.purpose, attempt: attempt + 1, category: categoryOf(problem), reason: reasonOf(problem), out: result.usage.outputTokens, max: request.maxOutputTokens });
    await recordAttempt({ ...base, attempt: attempt + 1, outcome: "invalid", error: problem, outputTokens: result.usage.outputTokens, truncated: Boolean(result.truncated), ms: result.latencyMs });
    if (attempt >= maxRepairs)
      throw new ProviderError(provider.id, "invalid_output", `Output failed validation after ${attempt + 1} attempt(s): ${describe(problem)}`);
    messages = [
      ...request.messages,
      ...(problem instanceof InternalOutput ? [] : [
        { role: "assistant" as const, parts: [{ kind: "text" as const, text: result.text.slice(0, 20_000) }] },
      ]),
      {
        role: "user",
        parts: [
          {
            kind: "text",
            text: `Your previous reply did not match the required JSON structure: ${describe(problem)}. Reply again with only the corrected JSON object. Do not change your assessment unless a field was invalid.`,
          },
        ],
      },
    ];
  }
}
