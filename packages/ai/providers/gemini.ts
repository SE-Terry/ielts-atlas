import {
  type AIProvider,
  type Capabilities,
  type ErrorKind,
  type GenerateRequest,
  type GenerateResult,
  type Health,
  type ModelInfo,
  ProviderError,
} from "../types";

/**
 * Google Gemini through the Interactions API (POST /v1beta/interactions), the request
 * format Google documents for current models (checked 2026-12-17). Interactions are sent
 * with `store: false`, so Google does not keep them as retrievable conversation state;
 * the paid-tier terms still allow limited logging for abuse detection. The API key is read
 * from server configuration and sent only in the x-goog-api-key header; it never appears in
 * URLs, logs or errors.
 */
export class GeminiProvider implements AIProvider {
  readonly id = "gemini";
  constructor(
    private readonly options: {
      apiKey: string;
      baseUrl: string;
      apiRevision: string;
      defaultModel: string;
      timeoutMs: number;
      thinkingLevel: "low" | "medium" | "high";
    },
  ) {}

  get defaultModel() {
    return this.options.defaultModel;
  }

  capabilities(): Capabilities {
    // Every current Gemini text model takes text, image and audio input (models page, 2026-12-17).
    return { text: true, image: true, audio: true, structuredOutput: true, external: true };
  }

  private headers() {
    return {
      "content-type": "application/json",
      "x-goog-api-key": this.options.apiKey,
      "api-revision": this.options.apiRevision,
    };
  }

  async healthCheck(): Promise<Health> {
    const start = performance.now();
    try {
      const models = await this.listModels();
      const ok = models.some((m) => m.id === this.defaultModel);
      return { ok, detail: ok ? `${this.defaultModel} available` : `${this.defaultModel} not listed for this key`, latencyMs: Math.round(performance.now() - start) };
    } catch (e) {
      return { ok: false, detail: e instanceof ProviderError ? `${e.kind}: ${e.message}` : String(e), latencyMs: Math.round(performance.now() - start) };
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    const out: ModelInfo[] = [];
    let token = "";
    for (let page = 0; page < 10; page++) {
      const url = `${this.options.baseUrl}/models?pageSize=200${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`;
      const res = await fetch(url, { headers: this.headers(), signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw await this.error(res);
      const data = (await res.json()) as {
        models?: { name: string; inputTokenLimit?: number; outputTokenLimit?: number }[];
        nextPageToken?: string;
      };
      for (const m of data.models ?? [])
        out.push({ id: m.name.replace(/^models\//, ""), inputTokenLimit: m.inputTokenLimit, outputTokenLimit: m.outputTokenLimit });
      if (!data.nextPageToken) break;
      token = data.nextPageToken;
    }
    return out;
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const model = request.model ?? this.defaultModel;
    const toContent = (parts: GenerateRequest["messages"][number]["parts"]) =>
      parts.map((p) =>
        p.kind === "text"
          ? { type: "text", text: p.text }
          : { type: p.kind, data: p.data.toString("base64"), mime_type: p.mime },
      );
    // A single user turn is sent as a content array; a conversation as user/model steps.
    const input =
      request.messages.length === 1 && request.messages[0].role === "user"
        ? toContent(request.messages[0].parts)
        : request.messages.map((m) => ({ type: m.role === "user" ? "user_input" : "model_output", content: toContent(m.parts) }));
    const body: Record<string, unknown> = {
      model,
      input,
      system_instruction: request.system,
      store: false,
      generation_config: {
        max_output_tokens: request.maxOutputTokens,
        thinking_level: request.reasoning ?? this.options.thinkingLevel,
      },
    };
    if (request.jsonSchema) body.response_format = { type: "text", mime_type: "application/json", schema: request.jsonSchema };

    const timeout = AbortSignal.timeout(request.timeoutMs ?? this.options.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const start = performance.now();
    let res: Response;
    try {
      res = await fetch(`${this.options.baseUrl}/interactions`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      if (request.signal?.aborted) throw new ProviderError(this.id, "cancelled", "Request cancelled", { outcomeUnknown: true });
      if (timeout.aborted)
        throw new ProviderError(this.id, "timeout", "Gemini did not answer in time", { outcomeUnknown: true });
      // The request may have reached Google before the connection failed.
      throw new ProviderError(this.id, "unavailable", `Gemini unreachable: ${e instanceof Error ? e.message : e}`, { outcomeUnknown: true });
    }
    if (!res.ok) throw await this.error(res);
    const data = (await res.json()) as {
      id?: string;
      status?: string;
      model?: string;
      steps?: { type: string; content?: { type: string; text?: string }[] }[];
      outputs?: { type: string; text?: string }[];
      usage?: {
        total_input_tokens?: number;
        total_output_tokens?: number;
        total_thought_tokens?: number;
        input_tokens_by_modality?: { modality: string; tokens: number }[];
      };
      errors?: { code?: string; message?: string }[];
    };
    if (data.status === "failed")
      throw new ProviderError(this.id, "server", `Interaction failed: ${data.errors?.[0]?.message ?? "no detail"}`);
    const text =
      data.steps
        ?.filter((s) => s.type === "model_output")
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("") ??
      data.outputs?.filter((o) => o.type === "text").map((o) => o.text ?? "").join("") ??
      "";
    const modality = (name: string) => data.usage?.input_tokens_by_modality?.find((m) => m.modality.toLowerCase() === name)?.tokens ?? 0;
    return {
      text,
      model,
      modelVersion: data.model ?? model,
      usage: {
        inputTokens: data.usage?.total_input_tokens ?? 0,
        outputTokens: data.usage?.total_output_tokens ?? 0,
        thoughtTokens: data.usage?.total_thought_tokens ?? 0,
        audioInputTokens: modality("audio"),
        imageInputTokens: modality("image"),
      },
      latencyMs: Math.round(performance.now() - start),
      truncated: data.status === "incomplete",
      providerRequestId: data.id ?? null,
    };
  }

  private async error(res: Response): Promise<ProviderError> {
    let code = "";
    let message = "";
    try {
      const body = (await res.json()) as { error?: { code?: string | number; message?: string; status?: string } };
      code = String(body.error?.code ?? body.error?.status ?? "");
      message = body.error?.message ?? "";
    } catch {
      // Non-JSON error body.
    }
    const retryAfter = Number(res.headers.get("retry-after"));
    const kindByStatus: Record<number, ErrorKind> = {
      400: "bad_request",
      401: "auth",
      402: "payment",
      403: "auth",
      404: "bad_request",
      429: code === "quota_exceeded" || /quota|RESOURCE_EXHAUSTED/i.test(`${code} ${message}`) ? "quota" : "rate_limit",
      499: "cancelled",
      500: "server",
      501: "unsupported",
      503: "unavailable",
      504: "timeout",
    };
    const kind = kindByStatus[res.status] ?? (res.status >= 500 ? "server" : "bad_request");
    // Messages from Google never contain the key, but trim them anyway.
    return new ProviderError(this.id, kind, `HTTP ${res.status} ${code}: ${message.slice(0, 300)}`, {
      status: res.status,
      retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
    });
  }
}
