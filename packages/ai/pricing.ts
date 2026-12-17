import type { Usage } from "./types";

/**
 * USD per 1M tokens (standard paid tier). Checked against the official Gemini pricing page
 * on 2026-12-17; override with AI_PRICING_JSON when prices change. Local inference has no
 * per-token price. Gemini bills thinking tokens as output.
 */
export type Price = { input: number; output: number; audioInput?: number; from?: string };

const BUILT_IN: Record<string, Price[]> = {
  "gemini-4-carbon": [{ input: 4, output: 20 }],
  "gemini-4-neon": [{ input: 3, output: 15 }],
  "gemini-4-hydrogen": [{ input: 1.5, output: 7.5 }],
  "gemini-3.8-flash": [
    { input: 0.75, output: 3.75 },
    { input: 1.5, output: 7.5, from: "2027-01-01" },
  ],
  "gemini-3.6-flash": [
    { input: 0.75, output: 3.75 },
    { input: 1.5, output: 7.5, from: "2027-01-01" },
  ],
  "gemini-3.5-flash-lite": [{ input: 0.3, output: 2.5 }],
  "gemini-3.1-flash-lite": [{ input: 0.25, output: 1.5, audioInput: 0.5 }],
};

export function priceFor(model: string, at = new Date(), overridesJson?: string): Price | null {
  if (overridesJson) {
    const overrides = JSON.parse(overridesJson) as Record<string, Price>;
    if (overrides[model]) return overrides[model];
  }
  const list = BUILT_IN[model];
  if (!list) return null;
  const day = at.toISOString().slice(0, 10);
  return [...list].reverse().find((p) => !p.from || p.from <= day) ?? list[0];
}

/** Cost of a call from its usage. Unknown models are priced conservatively (Gemini 4 Carbon). */
export function costUsd(model: string, usage: Usage, opts: { local?: boolean; at?: Date; overridesJson?: string } = {}) {
  if (opts.local) return 0;
  const price = priceFor(model, opts.at, opts.overridesJson) ?? BUILT_IN["gemini-4-carbon"][0];
  const textInput = usage.inputTokens - usage.audioInputTokens;
  const audioRate = price.audioInput ?? price.input;
  return (textInput * price.input + usage.audioInputTokens * audioRate + (usage.outputTokens + usage.thoughtTokens) * price.output) / 1_000_000;
}

/** 32 tokens per second of audio (Gemini audio tokenization). */
export const audioTokens = (seconds: number) => Math.ceil(seconds * 32);

/** Rough token count for planning (about 4 characters per token for English). */
export const roughTokens = (text: string) => Math.ceil(text.length / 4);
