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

/** Room for one picture in a local prompt. The model server scales every picture down to 1,024 tokens (its `vision.max_tokens`). */
export const IMAGE_TOKENS = 1_100;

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
      /** Models whose server can read pictures. */
      imageModels?: string[];
      extraBody?: Record<string, unknown>;
      /** Deadline for a token count, which may include a cold model load (measured 339 s). */
      countTimeoutMs?: number;
      /** Deadlines for one generation; see streamChat. */
      deadlines?: Partial<Deadlines>;
      /**
       * false: do not send the JSON schema as a sampling grammar (the reply is still validated
       * and repaired once). Grammar-constrained sampling costs generation speed in llama.cpp.
       */
      grammar?: boolean;
    },
  ) {}

  get defaultModel() {
    return this.options.defaultModel;
  }

  capabilities(model = this.defaultModel): Capabilities {
    return { text: true, image: this.options.imageModels?.includes(model) ?? false, audio: false, structuredOutput: this.options.grammar !== false, external: false };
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

  /**
   * Exact prompt size: the model's own chat template (/apply-template) and tokenizer
   * (/tokenize), reached through llama-swap's /upstream/<model>/ path. Loads the model if it
   * is not loaded (it is about to be needed anyway), so the timeout covers a cold start.
   * The tokenizer knows text only: a picture counts as the most it can take.
   */
  async countTokens(system: string, messages: GenerateRequest["messages"], model = this.defaultModel): Promise<number> {
    const base = `${this.root()}/upstream/${encodeURIComponent(model)}`;
    const { image } = this.capabilities(model);
    let pictures = 0;
    const text = (parts: GenerateRequest["messages"][number]["parts"]) =>
      parts.map((p) => {
        if (p.kind === "text") return p.text;
        if (p.kind === "image" && image) {
          pictures++;
          return "";
        }
        throw new ProviderError(this.id, "unsupported", `${model} cannot take ${p.kind} input`);
      }).join("");
    const signal = AbortSignal.timeout(this.options.countTimeoutMs ?? 900_000);
    // node:http, not fetch: the first request may wait several minutes for a cold model load and
    // fetch abandons any response whose headers take longer than 300 s (Phase 5.2 finding).
    const post = async (path: string, body: unknown) => {
      let res: { status: number; text: string };
      try {
        res = await postJson(`${base}${path}`, body, signal);
      } catch (e) {
        if (signal.aborted) throw new ProviderError(this.id, "timeout", `${path} took longer than the token-count deadline`);
        throw new ProviderError(this.id, "unavailable", `${path} failed: ${e instanceof Error ? e.message : e}`);
      }
      if (res.status < 200 || res.status >= 300) throw new ProviderError(this.id, res.status >= 500 ? "unavailable" : "bad_request", `${path} returned HTTP ${res.status}`);
      return JSON.parse(res.text);
    };
    const kwargs = (this.options.extraBody as { chat_template_kwargs?: unknown } | undefined)?.chat_template_kwargs;
    const { prompt } = (await post("/apply-template", {
      messages: [{ role: "system", content: system }, ...messages.map((m) => ({ role: m.role, content: text(m.parts) }))],
      ...(kwargs ? { chat_template_kwargs: kwargs } : {}),
    })) as { prompt: string };
    const { tokens } = (await post("/tokenize", { content: prompt, add_special: false, parse_special: true })) as { tokens: unknown[] };
    return tokens.length + pictures * IMAGE_TOKENS;
  }

  /** Whether llama-swap reports the model as loaded; unknown counts as not loaded. */
  async isLoaded(model = this.defaultModel) {
    try {
      return (await this.listModels()).some((m) => m.id === model && m.loaded);
    } catch {
      return false;
    }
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
      if (request.onStage && !(await this.isLoaded(model))) request.onStage("starting_model");
      let firstContentMs: number | undefined;
      const r = await streamChat(`${this.options.baseUrl}/chat/completions`, body, signal, { ...DEADLINES, ...this.options.deadlines }, () => {
        firstContentMs = Math.round(performance.now() - start);
        request.onStage?.("generating");
      });
      return {
        firstContentMs,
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

/** POST JSON and read the whole reply with node:http: no header timeout, only the caller's signal. */
export function postJson(url: string, body: unknown, signal: AbortSignal): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = httpRequest(url, { method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) }, signal }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(data);
  });
}

/**
 * POST a streaming chat completion with node:http rather than fetch: fetch (undici) gives up
 * if response headers take more than 300 s, and llama-swap sends nothing while it loads a
 * model (about 5 minutes cold) or, without streaming, until generation ends. The only limit
 * here is the caller's signal. Reasoning tokens (delta.reasoning_content) are not returned.
 */
export type Deadlines = {
  /** TCP connection to llama-swap (loopback). */
  connectMs: number;
  /** Request sent to first streamed byte: covers a cold model load and processing the prompt. */
  firstByteMs: number;
  /** Silence between streamed chunks once generation has started. */
  idleMs: number;
};
/**
 * Measured 2026-12-17/18: cold load 339 s (134 s with the files cached); prompt processing at
 * a few hundred tokens/s for up to 40k tokens; tokens then arrive several times a second.
 * The caller's signal carries the overall deadline (LOCAL_AI_TIMEOUT_MS).
 */
export const DEADLINES: Deadlines = { connectMs: 10_000, firstByteMs: 900_000, idleMs: 120_000 };

function streamChat(url: string, body: unknown, signal: AbortSignal, deadlines: Deadlines = DEADLINES, onFirstContent?: () => void) {
  return new Promise<{ text: string; model: string | null; id: string | null; finishReason: string | null; promptTokens: number; completionTokens: number }>(
    (resolve, reject) => {
      const payload = Buffer.from(JSON.stringify(body));
      const req = httpRequest(url, {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": payload.length, accept: "text/event-stream" },
        signal,
      });
      let timer: NodeJS.Timeout | undefined;
      const arm = (ms: number, kind: "unavailable" | "timeout", message: string) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          req.destroy();
          reject(new ProviderError("local", kind, message, { outcomeUnknown: kind === "timeout" }));
        }, ms);
      };
      const done = () => clearTimeout(timer);
      arm(deadlines.connectMs, "unavailable", "Could not connect to the local model server");
      req.on("socket", (sock) => {
        const started = () => arm(deadlines.firstByteMs, "timeout", "stream_stalled: the local model did not start answering in time");
        if (sock.connecting) sock.once("connect", started);
        else started();
      });
      req.on("error", (e) => {
        done();
        reject(e);
      });
      req.on("close", done);
      req.on("response", (res) => {
        res.on("data", () => {
          arm(deadlines.idleMs, "timeout", "stream_stalled: the local model stopped sending output");
        });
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
          if (choice?.delta?.content) {
            if (!out.text) onFirstContent?.();
            out.text += choice.delta.content;
          }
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
          done();
          try {
            handle(buffer.trim());
            // A stream that ends without a finish reason was cut off, not completed.
            if (!out.finishReason) throw new ProviderError("local", "unavailable", "stream_interrupted: the local model's output ended without finishing");
            resolve(out);
          } catch (e) {
            reject(e);
          }
        });
        res.on("error", (e) => {
          done();
          reject(e);
        });
      });
      req.end(payload);
    },
  );
}
