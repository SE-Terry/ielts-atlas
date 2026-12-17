import type { AIProvider, Capabilities, GenerateRequest, GenerateResult, Health, ModelInfo } from "../types";
import { ProviderError } from "../types";

type Script = string | ProviderError | ((request: GenerateRequest, call: number) => string | ProviderError);

/**
 * Deterministic provider for automated tests. Replies come from a script (one entry per
 * call, the last one repeating). Records every request so tests can check what a provider
 * was shown (for example, that an independent review never saw the other provider's output).
 */
export class MockAIProvider implements AIProvider {
  readonly calls: GenerateRequest[] = [];
  constructor(
    readonly id: string,
    private readonly script: Script[],
    private readonly caps: Partial<Capabilities> = {},
    readonly defaultModel = `${id}-mock-model`,
    private readonly delayMs = 0,
  ) {}
  capabilities(): Capabilities {
    return { text: true, image: false, audio: false, structuredOutput: true, external: false, ...this.caps };
  }
  async healthCheck(): Promise<Health> {
    return { ok: true, detail: "mock", latencyMs: 0 };
  }
  async listModels(): Promise<ModelInfo[]> {
    return [{ id: this.defaultModel, loaded: true }];
  }
  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const call = this.calls.length;
    this.calls.push(request);
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (request.signal?.aborted) throw new ProviderError(this.id, "cancelled", "Request cancelled");
    const entry = this.script[Math.min(call, this.script.length - 1)];
    const out = typeof entry === "function" ? entry(request, call) : entry;
    if (out instanceof ProviderError) throw out;
    const text = out;
    return {
      text,
      model: request.model ?? this.defaultModel,
      modelVersion: `${request.model ?? this.defaultModel}@test`,
      usage: { inputTokens: 1000, outputTokens: Math.ceil(text.length / 4), thoughtTokens: 0, audioInputTokens: 0, imageInputTokens: 0 },
      latencyMs: this.delayMs,
      truncated: false,
      providerRequestId: `mock-${call}`,
    };
  }
}
