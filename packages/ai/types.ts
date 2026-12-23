import type { z } from "zod";

/** One piece of input. Media parts are only sent to providers that declare the capability. */
export type Part =
  | { kind: "text"; text: string }
  | { kind: "image"; mime: string; data: Buffer }
  | { kind: "audio"; mime: string; data: Buffer };

export type Message = { role: "user" | "assistant"; parts: Part[] };

export type Capabilities = {
  text: true;
  image: boolean;
  audio: boolean;
  structuredOutput: boolean;
  /** Provider sends data off this machine. */
  external: boolean;
};

export type ReasoningLevel = "low" | "medium" | "high";

export type GenerateRequest = {
  /** Workload, for routing, accounting and logs. */
  purpose: "assessment" | "cross_review" | "consolidation" | "tutor" | "enrichment" | "benchmark" | "health";
  model?: string;
  system: string;
  messages: Message[];
  maxOutputTokens: number;
  reasoning?: ReasoningLevel;
  /** JSON Schema for constrained output (derived from a Zod schema by generateStructured). */
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Observable progress, reported only when the infrastructure shows it (e.g. a model load). */
  onStage?: (stage: "starting_model" | "generating") => void;
};

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  /** Reasoning tokens, billed as output by Gemini; included in outputTokens when a provider does not separate them. */
  thoughtTokens: number;
  audioInputTokens: number;
  imageInputTokens: number;
};

export type GenerateResult = {
  text: string;
  model: string;
  /** Exact model version the provider reports, when it reports one. */
  modelVersion: string | null;
  usage: Usage;
  latencyMs: number;
  /** Dispatch to first nonempty content delta, including any load and prefill. */
  firstContentMs?: number;
  /** Provider finished because of the output limit. */
  truncated: boolean;
  /** Provider-side identifier for support and reconciliation. */
  providerRequestId: string | null;
};

export type ErrorKind =
  | "auth"
  | "payment"
  | "rate_limit"
  | "quota"
  | "timeout"
  | "unavailable"
  | "bad_request"
  | "unsupported"
  | "invalid_output"
  | "cancelled"
  | "server";

const RETRYABLE: ErrorKind[] = ["rate_limit", "timeout", "unavailable", "server"];

export class ProviderError extends Error {
  readonly retryable: boolean;
  constructor(
    readonly provider: string,
    readonly kind: ErrorKind,
    message: string,
    readonly options: { status?: number; retryAfterMs?: number; outcomeUnknown?: boolean } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.retryable = RETRYABLE.includes(kind);
  }
  /** The request may have been processed (and billed) even though no answer arrived. */
  get outcomeUnknown() {
    return this.options.outcomeUnknown ?? false;
  }
}

export type ModelInfo = { id: string; inputTokenLimit?: number; outputTokenLimit?: number; loaded?: boolean };
export type Health = { ok: boolean; detail: string; latencyMs: number };

export interface AIProvider {
  readonly id: string;
  readonly defaultModel: string;
  capabilities(model?: string): Capabilities;
  healthCheck(): Promise<Health>;
  listModels(): Promise<ModelInfo[]>;
  generate(request: GenerateRequest): Promise<GenerateResult>;
}

export type Structured<T> = GenerateResult & { value: T; repairs: number };
export type SchemaOf<T> = z.ZodType<T>;
