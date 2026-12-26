import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { aiConfigSchema } from "../config";
import { estimateUsd } from "../gateway";
import { costUsd, priceFor } from "../pricing";
import { GeminiProvider } from "../providers/gemini";
import { MockAIProvider } from "../providers/mock";
import { IMAGE_TOKENS, OpenAICompatibleProvider } from "../providers/openai-compatible";
import { extractJson, generateStructured, jsonSchemaOf } from "../structured";
import { ProviderError } from "../types";

type Handler = (req: IncomingMessage, body: string) => { status?: number; json?: unknown; delayMs?: number; headers?: Record<string, string> };
const servers: Server[] = [];
async function fake(handler: Handler) {
  const seen: { url: string; headers: IncomingMessage["headers"]; body: unknown }[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    seen.push({ url: req.url ?? "", headers: req.headers, body: body ? JSON.parse(body) : null });
    const out = handler(req, body);
    if (out.delayMs) await new Promise((r) => setTimeout(r, out.delayMs));
    res.writeHead(out.status ?? 200, { "content-type": "application/json", ...out.headers });
    res.end(JSON.stringify(out.json ?? {}));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  servers.push(server);
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}
afterEach(async () => {
  for (const s of servers.splice(0)) await new Promise((r) => s.close(r));
});

const KEY = "test-key-0123456789abcdefghij";
const gemini = (url: string, timeoutMs = 5000) =>
  new GeminiProvider({ apiKey: KEY, baseUrl: url, apiRevision: "2026-05-20", defaultModel: "gemini-4-hydrogen", timeoutMs, thinkingLevel: "medium" });
const ask = { purpose: "assessment" as const, system: "sys", maxOutputTokens: 500, messages: [{ role: "user" as const, parts: [{ kind: "text" as const, text: "hello" }] }] };

describe("Gemini provider", () => {
  it("sends the key only as a header, disables storage, and reads text and usage", async () => {
    const f = await fake(() => ({
      json: {
        id: "int-1",
        status: "completed",
        model: "gemini-4-hydrogen",
        steps: [{ type: "user_input" }, { type: "model_output", content: [{ type: "text", text: '{"ok":true}' }] }],
        usage: { total_input_tokens: 120, total_output_tokens: 30, total_thought_tokens: 200, input_tokens_by_modality: [{ modality: "AUDIO", tokens: 64 }] },
      },
    }));
    const r = await gemini(f.url).generate({ ...ask, jsonSchema: { type: "object" } });
    expect(r.text).toBe('{"ok":true}');
    expect(r.usage).toMatchObject({ inputTokens: 120, outputTokens: 30, thoughtTokens: 200, audioInputTokens: 64 });
    const sent = f.seen[0];
    expect(sent.url).toBe("/interactions");
    expect(sent.headers["x-goog-api-key"]).toBe(KEY);
    expect(sent.url).not.toContain(KEY);
    expect(sent.body).toMatchObject({ model: "gemini-4-hydrogen", store: false, system_instruction: "sys", response_format: { mime_type: "application/json" } });
  });
  it("maps errors to kinds and never includes the key", async () => {
    const cases: [number, unknown, string, boolean][] = [
      [401, { error: { code: "authentication", message: "bad key" } }, "auth", false],
      [402, { error: { code: "payment_required", message: "billing" } }, "payment", false],
      [429, { error: { code: "rate_limit_exceeded", message: "slow down" } }, "rate_limit", true],
      [429, { error: { code: "quota_exceeded", message: "daily quota" } }, "quota", false],
      [503, { error: { code: "service_unavailable", message: "later" } }, "unavailable", true],
    ];
    for (const [status, json, kind, retryable] of cases) {
      const f = await fake(() => ({ status, json, headers: (status === 429 ? { "retry-after": "7" } : {}) as Record<string, string> }));
      const e = await gemini(f.url).generate(ask).catch((x) => x);
      expect(e).toBeInstanceOf(ProviderError);
      expect(e.kind, String(status)).toBe(kind);
      expect(e.retryable).toBe(retryable);
      expect(e.message).not.toContain(KEY);
      if (status === 429) expect(e.options.retryAfterMs).toBe(7000);
    }
  });
  it("marks a timeout as an unknown outcome (the request may have been billed)", async () => {
    const f = await fake(() => ({ delayMs: 500, json: {} }));
    const e = await gemini(f.url, 100).generate(ask).catch((x) => x);
    expect(e.kind).toBe("timeout");
    expect(e.outcomeUnknown).toBe(true);
  });
  it("reports truncated output", async () => {
    const f = await fake(() => ({ json: { status: "incomplete", steps: [{ type: "model_output", content: [{ type: "text", text: "{" }] }], usage: {} } }));
    expect((await gemini(f.url).generate(ask)).truncated).toBe(true);
  });
});

describe("local OpenAI-compatible provider", () => {
  const sse = (chunks: unknown[]) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  async function streaming(chunks: unknown[], opts: { delayMs?: number; status?: number; error?: string } = {}) {
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const server = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      seen.push({ url: req.url ?? "", body: JSON.parse(body) });
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      if (opts.status) {
        res.writeHead(opts.status, { "content-type": "application/json" });
        res.end(opts.error ?? "{}");
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      // Split mid-line to exercise buffering.
      const text = sse(chunks);
      res.write(text.slice(0, 17));
      setTimeout(() => res.end(text.slice(17)), 20);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
  }
  it("streams chat completions with a JSON schema, ignores reasoning and reads usage", async () => {
    const f = await streaming([
      { id: "c1", model: "qwen", choices: [{ delta: { reasoning_content: "thinking..." } }] },
      { id: "c1", model: "qwen", choices: [{ delta: { content: '{"a"' } }] },
      { id: "c1", model: "qwen", choices: [{ delta: { content: ":1}" }, finish_reason: "stop" }] },
      { id: "c1", model: "qwen", choices: [], usage: { prompt_tokens: 50, completion_tokens: 9 } },
    ]);
    const p = new OpenAICompatibleProvider({ baseUrl: `${f.url}/v1`, defaultModel: "qwen", timeoutMs: 5000 });
    const r = await p.generate({ ...ask, jsonSchema: { type: "object" } });
    expect(r.firstContentMs).toBeGreaterThanOrEqual(0);
    expect(r.firstContentMs).toBeLessThanOrEqual(r.latencyMs);
    expect(r.text).toBe('{"a":1}');
    expect(r.usage).toMatchObject({ inputTokens: 50, outputTokens: 9 });
    expect(r.truncated).toBe(false);
    expect(f.seen[0].url).toBe("/v1/chat/completions");
    expect(f.seen[0].body).toMatchObject({ model: "qwen", stream: true, response_format: { type: "json_schema" } });
    expect(p.capabilities().external).toBe(false);
  });
  it("marks a reply cut off by the token limit as truncated", async () => {
    const f = await streaming([{ choices: [{ delta: { content: '{"a":' }, finish_reason: "length" }] }]);
    const p = new OpenAICompatibleProvider({ baseUrl: `${f.url}/v1`, defaultModel: "qwen", timeoutMs: 5000 });
    expect((await p.generate(ask)).truncated).toBe(true);
  });
  it("reports a context-size error as a bad request with the server's message", async () => {
    const f = await streaming([], { status: 400, error: '{"error":{"code":400,"message":"request (8245 tokens) exceeds the available context size (8192 tokens)"}}' });
    const p = new OpenAICompatibleProvider({ baseUrl: `${f.url}/v1`, defaultModel: "qwen", timeoutMs: 5000 });
    const e = await p.generate(ask).catch((x) => x);
    expect(e.kind).toBe("bad_request");
    expect(e.message).toContain("exceeds the available context size");
  });
  it("applies only the caller's deadline, not a fixed header timeout", async () => {
    const f = await streaming([{ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }], { delayMs: 1500 });
    const slow = new OpenAICompatibleProvider({ baseUrl: `${f.url}/v1`, defaultModel: "qwen", timeoutMs: 5000 });
    expect((await slow.generate(ask)).text).toBe("ok");
    const strict = new OpenAICompatibleProvider({ baseUrl: `${f.url}/v1`, defaultModel: "qwen", timeoutMs: 500 });
    expect((await strict.generate(ask).catch((x) => x)).kind).toBe("timeout");
  });
  async function scripted(handler: (res: import("node:http").ServerResponse) => void) {
    const server = createServer(async (req, res) => {
      for await (const _ of req) {
      }
      handler(res);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    servers.push(server);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const chunk = (c: unknown) => `data: ${JSON.stringify(c)}\n\n`;
  it("stops a stream that goes silent mid-answer (inactivity deadline)", async () => {
    const url = await scripted((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ choices: [{ delta: { content: '{"a"' } }] }));
      // ...then nothing.
    });
    const p = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 10_000, deadlines: { idleMs: 300 } });
    const e = await p.generate(ask).catch((x) => x);
    expect(e.kind).toBe("timeout");
    expect(e.message).toMatch(/stream_stalled.*stopped sending/);
  });
  it("waits longer for the first byte (model loading) than between tokens", async () => {
    const url = await scripted((res) => {
      setTimeout(() => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.end(chunk({ choices: [{ delta: { content: "ok" }, finish_reason: "stop" }] }) + "data: [DONE]\n\n");
      }, 700);
    });
    const p = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 10_000, deadlines: { firstByteMs: 2000, idleMs: 300 } });
    expect((await p.generate(ask)).text).toBe("ok");
    const strict = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 10_000, deadlines: { firstByteMs: 300 } });
    expect((await strict.generate(ask).catch((x) => x)).message).toMatch(/did not start answering/);
  });
  it("treats a stream that ends without a finish reason as interrupted, not complete", async () => {
    const url = await scripted((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(chunk({ choices: [{ delta: { content: '{"a":1' } }] }));
    });
    const p = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 5000 });
    const e = await p.generate(ask).catch((x) => x);
    expect(e.kind).toBe("unavailable");
    expect(e.retryable).toBe(true);
    expect(e.message).toMatch(/stream_interrupted/);
  });
  it("cancels promptly when the worker aborts (lost lease, shutdown)", async () => {
    const url = await scripted((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ choices: [{ delta: { content: "x" } }] }));
    });
    const p = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 10_000 });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    const t = Date.now();
    const e = await p.generate({ ...ask, signal: controller.signal }).catch((x) => x);
    expect(e.kind).toBe("cancelled");
    expect(Date.now() - t).toBeLessThan(2000);
  });
  it("refuses audio instead of pretending to hear it", async () => {
    const p = new OpenAICompatibleProvider({ baseUrl: "http://127.0.0.1:9/v1", defaultModel: "qwen", timeoutMs: 1000 });
    const e = await p
      .generate({ ...ask, messages: [{ role: "user", parts: [{ kind: "audio", mime: "audio/webm", data: Buffer.from("x") }] }] })
      .catch((x) => x);
    expect(e.kind).toBe("unsupported");
  });
  it("reports an unreachable server as unavailable", async () => {
    const p = new OpenAICompatibleProvider({ baseUrl: "http://127.0.0.1:9/v1", defaultModel: "qwen", timeoutMs: 1000 });
    expect((await p.generate(ask).catch((x) => x)).kind).toBe("unavailable");
  });
});

describe("structured output", () => {
  const schema = z.object({ band: z.number().min(0).max(9), notes: z.array(z.string()) });
  it("extracts JSON from fenced or chatty replies", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":{"b":"}"}} thanks')).toEqual({ a: { b: "}" } });
  });
  it("repairs invalid output once, then accepts valid output", async () => {
    const p = new MockAIProvider("m", ['{"band": 12, "notes": []}', '{"band": 6.5, "notes": ["ok"]}']);
    const r = await generateStructured(p, ask, schema, 1);
    expect(r.value.band).toBe(6.5);
    expect(r.repairs).toBe(1);
    // The repair turn shows the model its own reply and the validation error only.
    expect(JSON.stringify(p.calls[1].messages.at(-1))).toContain("did not match");
  });
  it("never returns invalid output after the repair budget", async () => {
    const p = new MockAIProvider("m", ["not json at all"]);
    const e = await generateStructured(p, ask, schema, 1).catch((x) => x);
    expect(e.kind).toBe("invalid_output");
    expect(p.calls).toHaveLength(2);
  });
  it("produces a JSON Schema without keywords providers reject", () => {
    const s = JSON.stringify(jsonSchemaOf(z.object({ t: z.string().min(3) })));
    expect(s).not.toContain("$schema");
    expect(s).not.toContain("minLength");
  });
});

describe("pricing and budgets", () => {
  it("applies scheduled price changes by date", () => {
    expect(priceFor("gemini-3.8-flash", new Date("2026-12-20"))?.input).toBe(0.75);
    expect(priceFor("gemini-3.8-flash", new Date("2027-01-02"))?.input).toBe(1.5);
  });
  it("bills thinking as output and local calls as free", () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 0, thoughtTokens: 1_000_000, audioInputTokens: 0, imageInputTokens: 0 };
    expect(costUsd("gemini-4-hydrogen", usage)).toBeCloseTo(9);
    expect(costUsd("qwen", usage, { local: true })).toBe(0);
  });
  it("estimates an upper bound from the output allowance", () => {
    const config = aiConfigSchema.parse({});
    const est = estimateUsd(config, "gemini-4-hydrogen", { ...ask, maxOutputTokens: 10_000 });
    expect(est).toBeGreaterThanOrEqual((10_000 * 7.5) / 1_000_000);
  });
});

describe("configuration", () => {
  it("has safe defaults and keeps AI off unless enabled", () => {
    const c = aiConfigSchema.parse({});
    expect(c.AI_ENABLED).toBe(false);
    expect(c.AI_DAILY_BUDGET_USD).toBeGreaterThan(0);
    expect(c.AI_MONTHLY_BUDGET_USD).toBe(10); // the monthly Google credit
    expect(c.LOCAL_AI_MAX_CONCURRENT_REQUESTS).toBe(1);
  });
  it("only allows a loopback local endpoint", () => {
    expect(aiConfigSchema.safeParse({ LOCAL_AI_BASE_URL: "http://192.168.1.5:11434/v1" }).success).toBe(false);
    expect(aiConfigSchema.safeParse({ LOCAL_AI_BASE_URL: "http://127.0.0.1:11434/v1" }).success).toBe(true);
  });
});

describe("embedding batches", () => {
  it("bounds batches by size and count, keeping order and every item", async () => {
    const { batches } = await import("../embeddings");
    const items = [3000, 1500, 600, 4000, 100, 100, 100].map((n, i) => ({ i, n }));
    const out = batches(items, (x) => x.n, 5000, 3);
    expect(out.map((b) => b.map((x) => x.i))).toEqual([[0, 1], [2, 3, 4], [5, 6]]);
    expect(out.flat()).toHaveLength(items.length);
    // An item larger than the budget still gets its own batch.
    expect(batches([{ n: 9000 }], (x) => x.n, 5000, 3)).toHaveLength(1);
  });
});

describe("JSON schema for providers", () => {
  it("drops annotation keywords but keeps fields whose names look like them", async () => {
    const { jsonSchemaOf } = await import("../structured");
    const schema = jsonSchemaOf(z.object({ examples: z.array(z.string().max(10)).describe("x"), default: z.string(), pattern: z.number() }).meta({ examples: [{}] }));
    const props = (schema as { properties: Record<string, Record<string, unknown>> }).properties;
    expect(Object.keys(props).sort()).toEqual(["default", "examples", "pattern"]);
    expect((schema as { required: string[] }).required.sort()).toEqual(["default", "examples", "pattern"]);
    expect(schema).not.toHaveProperty("examples");
    expect(JSON.stringify(props.examples)).not.toContain("maxLength");
  });
  it("labels a failed reply without its text", async () => {
    const { reasonOf } = await import("../structured");
    const r = z.object({ a: z.string().max(3) }).safeParse({ a: "private words" });
    expect(reasonOf(r.error)).toBe("a:too_big");
    expect(reasonOf(new SyntaxError("Unexpected token in private words"))).toBe("not valid JSON");
  });
  it("states dropped length limits in the field description", async () => {
    const { jsonSchemaOf } = await import("../structured");
    const schema = jsonSchemaOf(z.object({ a: z.string().max(900), b: z.array(z.string().max(300).describe("One point.")) }));
    const props = (schema as { properties: Record<string, Record<string, unknown>> }).properties;
    expect(props.a.description).toBe("At most 900 characters.");
    expect((props.b.items as Record<string, unknown>).description).toBe("One point. At most 300 characters.");
  });
});

describe("local token counting (Phase 5.2: cold model loads)", () => {
  it("counts through apply-template and tokenize over node:http, waiting for a slow model load", async () => {
    const server = createServer(async (req, res) => {
      for await (const _ of req) {
      }
      await new Promise((r) => setTimeout(r, 300)); // stands in for a cold load before headers
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(req.url?.endsWith("/apply-template") ? { prompt: "abc" } : { tokens: [1, 2, 3, 4] }));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const p = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 5000 });
      expect(await p.countTokens("s", [{ role: "user", parts: [{ kind: "text", text: "hi" }] }])).toBe(4);
      // A picture counts as the most it can take, for a model that reads pictures; another model is not sent one.
      const withPicture = [{ role: "user" as const, parts: [{ kind: "text" as const, text: "hi" }, { kind: "image" as const, mime: "image/png", data: Buffer.from("png") }] }];
      const sees = new OpenAICompatibleProvider({ baseUrl: `${url}/v1`, defaultModel: "qwen", timeoutMs: 5000, imageModels: ["qwen"] });
      expect(await sees.countTokens("s", withPicture)).toBe(4 + IMAGE_TOKENS);
      expect([sees.capabilities().image, sees.capabilities("other").image, p.capabilities().image]).toEqual([true, false, false]);
      await expect(p.countTokens("s", withPicture)).rejects.toMatchObject({ kind: "unsupported" });
    } finally {
      server.close();
    }
  });
  it("turns a refused connection into a retryable provider error", async () => {
    const p = new OpenAICompatibleProvider({ baseUrl: "http://127.0.0.1:9/v1", defaultModel: "qwen", timeoutMs: 5000 });
    const e = await p.countTokens("s", [{ role: "user", parts: [{ kind: "text", text: "hi" }] }]).catch((x) => x);
    expect(e).toBeInstanceOf(ProviderError);
    expect(e.retryable).toBe(true);
  });
});
