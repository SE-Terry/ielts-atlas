import { z } from "zod";
import { log } from "../database";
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

/** A content-free label for a failed reply: schema paths and rule codes, or the kind of failure. */
export function reasonOf(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.slice(0, 8).map((i) => `${i.path.join(".")}:${i.code}`).join("; ");
  if (error instanceof SyntaxError) return "not valid JSON";
  return /cut off/.test(String(error)) ? "cut off at the output limit" : "other";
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
): Promise<Structured<T>> {
  const jsonSchema = jsonSchemaOf(schema);
  const caps = provider.capabilities(request.model);
  let messages = request.messages;
  const usage = { inputTokens: 0, outputTokens: 0, thoughtTokens: 0, audioInputTokens: 0, imageInputTokens: 0 };
  let latencyMs = 0;
  for (let attempt = 0; ; attempt++) {
    const result = await provider.generate({
      ...request,
      messages,
      jsonSchema: caps.structuredOutput ? jsonSchema : undefined,
    });
    for (const k of Object.keys(usage) as (keyof typeof usage)[]) usage[k] += result.usage[k];
    latencyMs += result.latencyMs;
    let problem: unknown;
    try {
      if (result.truncated) throw new Error("The reply was cut off at the output limit; write shorter text in every field");
      const value = schema.parse(extractJson(result.text));
      return { ...result, usage, latencyMs, value, repairs: attempt };
    } catch (error) {
      problem = error;
    }
    // Record why a repair was needed (paths and rule names only, never the reply text, which can
    // quote the learner): without this a repaired run leaves no trace of what went wrong.
    log.warn({ event: "ai-repair", provider: provider.id, model: request.model, purpose: request.purpose, attempt: attempt + 1, reason: reasonOf(problem) });
    if (attempt >= maxRepairs)
      throw new ProviderError(provider.id, "invalid_output", `Output failed validation after ${attempt + 1} attempt(s): ${describe(problem)}`);
    messages = [
      ...request.messages,
      { role: "assistant", parts: [{ kind: "text", text: result.text.slice(0, 20_000) }] },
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
