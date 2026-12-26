import { z } from "zod";

/**
 * AI configuration, read from the server-side environment only (the API and the
 * assessment worker load `.env` and the git-ignored, mode-600 `.env.ai`). The web server
 * and the Vercel front door never see these values. Every limit has a safe default, so a
 * missing variable never means "unlimited".
 */
const flag = z.enum(["true", "false"]).default("false").transform((v) => v === "true");
const positive = (fallback: number) => z.coerce.number().positive().default(fallback);
const count = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

/** Local inference must stay on this machine: only loopback hosts are accepted. */
const loopbackUrl = z
  .url()
  .refine((u) => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(u).hostname), "LOCAL_AI_BASE_URL must be a loopback address");

export const aiConfigSchema = z.object({
  /** Master switch (emergency kill switch): false stops every new AI request; results stay readable. */
  AI_ENABLED: flag,
  /** Per-feature switches, each subordinate to AI_ENABLED and to the beta allowlist. */
  AI_WRITING_ENABLED: flag,
  /**
   * The owner's decision that the Task 1 pictures Atlas drew (atlas-academic, atlas-practice) may go to Google Gemini
   * for a learner who agreed to the cloud reviewer. Private pictures never do, whatever this says. The notice to
   * learners names it (CloudDisclosure), so it may be on only where that notice is live.
   */
  AI_ATLAS_VISUAL_CLOUD_ENABLED: flag,
  /**
   * Writing Task 1 visuals for the reviewer on this server: the pictures, private ones included, if its model reads
   * pictures (LOCAL_AI_IMAGE_MODELS), and Atlas's descriptions of them: maps and processes (VisualV1), recovered
   * charts of the practice bank (VisualV2). Off by default: only the official samples are used.
   * On, it serves the learners who have the companion (COMPANION_USERS), and each description still needs its reviewed row.
   */
  AI_PRACTICE_VISUAL_LOCAL_ENABLED: flag,
  AI_SPEAKING_ENABLED: flag,
  AI_TUTOR_ENABLED: flag,
  /** Shows stored AI study notes on vocabulary entries and allows enrichment jobs (never bulk by default). */
  AI_VOCABULARY_ENRICHMENT_ENABLED: flag,
  /** false: one reviewer per assessment (local when available) instead of Gemini + local. */
  AI_DUAL_REVIEW_ENABLED: flag.default(true),
  /**
   * Who may use AI features: comma-separated user ids, or "*" for every learner. Empty means
   * nobody (the safe default). Enforced by the API, not only by hiding buttons.
   */
  AI_BETA_USERS: z
    .string()
    .default("")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  /**
   * The learning companion (Phase 10A) and, while it is on, who has it: user ids or "*". Empty means nobody.
   * It narrows AI_BETA_USERS for the tutor, the examiner and coaching only; assessments do not depend on it.
   */
  COMPANION_ENABLED: flag,
  COMPANION_USERS: z
    .string()
    .default("")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  AI_ASSESSMENT_DEFAULT_MODE: z.enum(["dual", "local", "cloud"]).default("dual"),
  // Writing took about 16 minutes of work per answer in the timed mock of Phase 9.11 (docs/phase8-scoring.md).
  AI_ASSESSMENT_EXPECTED_MINUTES_MIN: count(10),
  AI_ASSESSMENT_EXPECTED_MINUTES_MAX: count(25),
  /** Waiting-time estimate shown for Speaking (measured separately from Writing; see reports/phase5.2-speaking-performance.md). */
  AI_SPEAKING_EXPECTED_MINUTES_MIN: count(5),
  AI_SPEAKING_EXPECTED_MINUTES_MAX: count(15),

  GEMINI_ENABLED: flag,
  GEMINI_API_KEY: z.string().min(20).optional(),
  GEMINI_BASE_URL: z.url().default("https://generativelanguage.googleapis.com/v1beta"),
  GEMINI_API_REVISION: z.string().default("2026-05-20"),
  GEMINI_ASSESSMENT_MODEL: z.string().default("gemini-4-hydrogen"),
  GEMINI_RECONCILIATION_MODEL: z.string().default("gemini-4-hydrogen"),
  GEMINI_FAST_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_THINKING_LEVEL: z.enum(["low", "medium", "high"]).default("medium"),
  GEMINI_MAX_CONCURRENT_REQUESTS: count(2),
  GEMINI_TIMEOUT_MS: count(300_000),

  LOCAL_AI_ENABLED: flag,
  LOCAL_AI_BASE_URL: loopbackUrl.default("http://127.0.0.1:11434/v1"),
  LOCAL_AI_MODEL: z.string().default("qwen4-ielts-64k"),
  LOCAL_AI_FAST_MODEL: z.string().optional(),
  /** Models of the local server that can read pictures, separated by commas. Empty: text only. The server must have its picture reader on. */
  LOCAL_AI_IMAGE_MODELS: z
    .string()
    .default("")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  /** Extra JSON merged into local chat requests, e.g. {"chat_template_kwargs":{"enable_thinking":false}}. */
  /** Context window of the local model as configured in llama-swap (prompt + answer must fit). */
  LOCAL_AI_CONTEXT_TOKENS: count(65536),
  /**
   * Optional long-context model (a second llama-swap entry, e.g. the 64k profile). Used only for
   * a prompt that cannot fit LOCAL_AI_MODEL even without optional references.
   */
  LOCAL_AI_LONG_CONTEXT_MODEL: z.string().optional(),
  LOCAL_AI_LONG_CONTEXT_TOKENS: count(65536),
  /** Prompt budget ("auto-compact" point): optional references are dropped above this many prompt tokens. */
  LOCAL_AI_PROMPT_BUDGET_TOKENS: count(40000),
  LOCAL_AI_EXTRA_BODY: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      try {
        return JSON.parse(v) as Record<string, unknown>;
      } catch {
        ctx.addIssue({ code: "custom", message: "LOCAL_AI_EXTRA_BODY must be JSON" });
        return z.NEVER;
      }
    }),
  LOCAL_AI_MAX_CONCURRENT_REQUESTS: count(1),
  /** Local Writing review format: "concise" trims repeated explanation (same fields, tighter limits). */
  LOCAL_AI_OUTPUT_STYLE: z.enum(["standard", "concise"]).default("standard"),
  /** Send the JSON schema to llama.cpp as a sampling grammar (true) or rely on validation and one repair (false). */
  LOCAL_AI_GRAMMAR: flag.default(true),
  /** Answer reservation for a local Writing review (tokens). */
  LOCAL_AI_REVIEW_MAX_OUTPUT_TOKENS: count(3000),
  LOCAL_AI_TIMEOUT_MS: count(1_800_000),

  AI_CROSS_REVIEW_ENABLED: flag.default(true),
  AI_DISAGREEMENT_THRESHOLD: positive(1.0),
  AI_MAX_CROSS_REVIEW_ROUNDS: count(1),
  AI_MAX_REPAIR_ATTEMPTS: count(1),

  AI_DAILY_BUDGET_USD: positive(2),
  AI_MONTHLY_BUDGET_USD: positive(10),
  AI_USER_DAILY_ASSESSMENT_LIMIT: count(6),
  AI_USER_MAX_PENDING_ASSESSMENTS: count(2),
  AI_USER_DAILY_TUTOR_MESSAGES: count(60),
  AI_MAX_ESSAY_WORDS: count(1200),

  AI_WORKER_CONCURRENCY: count(2),
  AI_JOB_LEASE_SECONDS: count(120),
  AI_JOB_MAX_ATTEMPTS: count(4),

  AI_STORAGE_PATH: z.string().default("/mnt/data/ielts-atlas"),

  // Speaking audio
  SPEAKING_AUDIO_ENABLED: flag,
  /**
   * Sending recordings to Google Gemini (audio-aware review). Independent of GEMINI_ENABLED for
   * Writing: false keeps Speaking local-only (Whisper transcript + local model) for everyone.
   */
  GEMINI_AUDIO_ENABLED: flag,
  /** Local-only Speaking assessment (transcript + measurements, no Google). Default on. */
  AI_SPEAKING_LOCAL_ENABLED: flag.default(true),
  AI_MAX_RECORDING_SECONDS: count(240),
  AI_MIN_RECORDING_SECONDS: count(2),
  AI_MAX_RECORDING_BYTES: count(3_000_000),
  AI_RECORDING_RETENTION_DAYS: count(180),
  STT_ENABLED: flag,
  STT_BASE_URL: loopbackUrl.default("http://127.0.0.1:11437/v1"),
  STT_API_KEY: z.string().optional(),
  STT_MODEL: z.string().default("whisper-small.en-q5_1"),
  STT_TIMEOUT_MS: count(600_000),

  // Search by meaning (local embeddings server, loopback only)
  EMBEDDINGS_ENABLED: flag,
  EMBEDDINGS_BASE_URL: loopbackUrl.default("http://127.0.0.1:11436/v1"),
  EMBEDDINGS_MODEL: z.string().default("bge-small-en-v1.5"),
  /** Test only: "scripted" replaces both providers with deterministic fakes (refused unless the database is a test database). */
  AI_TEST_PROVIDERS: z.enum(["none", "scripted"]).default("none"),
  /** Per-model prices, USD per 1M tokens, overriding the built-in table (JSON). */
  AI_PRICING_JSON: z.string().optional(),
});

export type AIConfig = z.infer<typeof aiConfigSchema>;

let cached: AIConfig | undefined;
export function aiConfig(env: NodeJS.ProcessEnv = process.env): AIConfig {
  if (env === process.env && cached) return cached;
  const parsed = aiConfigSchema.safeParse(env);
  if (!parsed.success) {
    // Never echo values: they may include the API key.
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid AI configuration (${fields})`);
  }
  if (env === process.env) cached = parsed.data;
  return parsed.data;
}
