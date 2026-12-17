import { request as httpRequest } from "node:http";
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
    body.stream = true;
    body.stream_options = { include_usage: true };
    const timeout = AbortSignal.timeout(request.timeoutMs ?? this.options.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const start = performance.now();
    try {
      const r = await streamChat(`${this.options.baseUrl}/chat/completions`, body, signal);
      return {
        text: r.text,
        model,
        modelVersion: r.model ?? model,
        usage: { inputTokens: r.promptTokens, outputTokens: r.completionTokens, thoughtTokens: 0, audioInputTokens: 0, imageInputTokens: 0 },
        latencyMs: Math.round(performance.now() - start),
        truncated: r.finishReason === "length",
        providerRequestId: r.id,
      };
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      if (request.signal?.aborted) throw new ProviderError(this.id, "cancelled", "Request cancelled");
      if (timeout.aborted) throw new ProviderError(this.id, "timeout", "Local model did not answer in time");
      throw new ProviderError(this.id, "unavailable", `Local model server unreachable: ${e instanceof Error ? e.message : e}`);
    }
  }
}

/**
 * POST a streaming chat completion with node:http rather than fetch: fetch (undici) gives up
 * if response headers take more than 300 s, and llama-swap sends nothing while it loads a
 * model (about 5 minutes cold) or, without streaming, until generation ends. The only limit
 * here is the caller's signal. Reasoning tokens (delta.reasoning_content) are not returned.
 */
function streamChat(url: string, body: unknown, signal: AbortSignal) {
  return new Promise<{ text: string; model: string | null; id: string | null; finishReason: string | null; promptTokens: number; completionTokens: number }>(
    (resolve, reject) => {
      const payload = Buffer.from(JSON.stringify(body));
      const req = httpRequest(url, {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": payload.length, accept: "text/event-stream" },
        signal,
      });
      req.on("error", reject);
      req.on("response", (res) => {
        res.setEncoding("utf8");
        if ((res.statusCode ?? 500) >= 400) {
          let detail = "";
          res.on("data", (c: string) => {
            if (detail.length < 300) detail += c;
          });
          res.on("end", () => {
            const status = res.statusCode ?? 500;
            const kind = status === 400 ? "bad_request" : status === 429 ? "rate_limit" : status >= 500 ? "server" : "unavailable";
            reject(new ProviderError("local", kind, `HTTP ${status}: ${detail.slice(0, 300)}`, { status }));
          });
          return;
        }
        const out = { text: "", model: null as string | null, id: null as string | null, finishReason: null as string | null, promptTokens: 0, completionTokens: 0 };
        let buffer = "";
        const handle = (line: string) => {
          if (!line.startsWith("data:")) return;
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") return;
          let chunk: {
            id?: string;
            model?: string;
            choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number };
            error?: { message?: string };
          };
          try {
            chunk = JSON.parse(data);
          } catch {
            return;
          }
          if (chunk.error) throw new ProviderError("local", "server", chunk.error.message ?? "Model server error");
          out.id ??= chunk.id ?? null;
          out.model ??= chunk.model ?? null;
          const choice = chunk.choices?.[0];
          if (choice?.delta?.content) out.text += choice.delta.content;
          if (choice?.finish_reason) out.finishReason = choice.finish_reason;
          if (chunk.usage) {
            out.promptTokens = chunk.usage.prompt_tokens ?? out.promptTokens;
            out.completionTokens = chunk.usage.completion_tokens ?? out.completionTokens;
          }
        };
        res.on("data", (c: string) => {
          buffer += c;
          let nl = buffer.indexOf("\n");
          try {
            while (nl >= 0) {
              handle(buffer.slice(0, nl).trim());
              buffer = buffer.slice(nl + 1);
              nl = buffer.indexOf("\n");
            }
          } catch (e) {
            req.destroy();
            reject(e);
          }
        });
        res.on("end", () => {
          try {
            handle(buffer.trim());
            resolve(out);
          } catch (e) {
            reject(e);
          }
        });
        res.on("error", reject);
      });
      req.end(payload);
    },
  );
}
