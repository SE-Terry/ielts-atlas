import {
  type AIProvider,
  type Capabilities,
  type GenerateRequest,
  type GenerateResult,
  type Health,
  type ModelInfo,
  ProviderError,
} from "../types";

/**
 * Local inference through an OpenAI-compatible server (llama-swap in front of llama.cpp).
 * The base URL is server configuration, restricted to loopback by the config schema.
 * Text only unless the configured model is declared multimodal; this provider never
 * claims to hear audio.
 */
export class OpenAICompatibleProvider implements AIProvider {
  readonly id = "local";
  constructor(
    private readonly options: {
      baseUrl: string;
      defaultModel: string;
      timeoutMs: number;
      imageModels?: string[];
      extraBody?: Record<string, unknown>;
    },
  ) {}

  get defaultModel() {
    return this.options.defaultModel;
  }

  capabilities(model = this.defaultModel): Capabilities {
    return { text: true, image: this.options.imageModels?.includes(model) ?? false, audio: false, structuredOutput: true, external: false };
  }

  private root() {
    return this.options.baseUrl.replace(/\/v1\/?$/, "");
  }

  async healthCheck(): Promise<Health> {
    const start = performance.now();
    try {
      const models = await this.listModels();
      const ok = models.some((m) => m.id === this.defaultModel);
      return {
        ok,
        detail: ok ? `${this.defaultModel} available${models.find((m) => m.id === this.defaultModel)?.loaded ? " (loaded)" : ""}` : `${this.defaultModel} not offered`,
        latencyMs: Math.round(performance.now() - start),
      };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : String(e), latencyMs: Math.round(performance.now() - start) };
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${this.options.baseUrl}/models`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new ProviderError(this.id, "unavailable", `Model list returned HTTP ${res.status}`);
    const data = (await res.json()) as { data: { id: string }[] };
    let loaded: string[] = [];
    try {
      const running = (await (await fetch(`${this.root()}/running`, { signal: AbortSignal.timeout(5000) })).json()) as {
        running?: { model: string; state: string }[];
      };
      loaded = running.running?.filter((r) => r.state === "ready").map((r) => r.model) ?? [];
    } catch {
      // /running is a llama-swap extension; plain OpenAI-compatible servers lack it.
    }
    return data.data.map((m) => ({ id: m.id, loaded: loaded.includes(m.id) }));
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const model = request.model ?? this.defaultModel;
    const caps = this.capabilities(model);
    const toContent = (parts: GenerateRequest["messages"][number]["parts"]) =>
      parts.map((p) => {
        if (p.kind === "text") return { type: "text", text: p.text };
        if (p.kind === "image" && caps.image) return { type: "image_url", image_url: { url: `data:${p.mime};base64,${p.data.toString("base64")}` } };
        throw new ProviderError(this.id, "unsupported", `${model} cannot take ${p.kind} input`);
      });
    const body: Record<string, unknown> = {
      ...this.options.extraBody,
      model,
      max_tokens: request.maxOutputTokens,
      messages: [
        { role: "system", content: request.system },
        ...request.messages.map((m) => ({ role: m.role, content: toContent(m.parts) })),
      ],
    };
    if (request.jsonSchema)
      body.response_format = { type: "json_schema", json_schema: { name: "output", strict: true, schema: request.jsonSchema } };
    const timeout = AbortSignal.timeout(request.timeoutMs ?? this.options.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const start = performance.now();
    let res: Response;
    try {
      res = await fetch(`${this.options.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      if (request.signal?.aborted) throw new ProviderError(this.id, "cancelled", "Request cancelled");
      if (timeout.aborted) throw new ProviderError(this.id, "timeout", "Local model did not answer in time");
      throw new ProviderError(this.id, "unavailable", `Local model server unreachable: ${e instanceof Error ? e.message : e}`);
    }
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      const kind = res.status === 400 ? "bad_request" : res.status === 429 ? "rate_limit" : res.status >= 500 ? "server" : "unavailable";
      throw new ProviderError(this.id, kind, `HTTP ${res.status}: ${detail}`, { status: res.status });
    }
    const data = (await res.json()) as {
      model?: string;
      id?: string;
      choices: { message: { content: string | null }; finish_reason: string }[];
      usage?: { prompt_tokens: number; completion_tokens: number };
    };
    const choice = data.choices?.[0];
    return {
      text: choice?.message?.content ?? "",
      model,
      modelVersion: data.model ?? model,
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
        thoughtTokens: 0,
        audioInputTokens: 0,
        imageInputTokens: 0,
      },
      latencyMs: Math.round(performance.now() - start),
      truncated: choice?.finish_reason === "length",
      providerRequestId: data.id ?? null,
    };
  }
}
