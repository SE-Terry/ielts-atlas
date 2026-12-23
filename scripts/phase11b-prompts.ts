// Offline only. Run after seeding the Phase 10 preview with synthetic learners.
// TOKENIZER is llama-tokenize, GGUF is its existing first shard. Print counts only.
import { spawnSync } from "node:child_process";
import { compose } from "../apps/api/src/companion/prompt";
import { lookUp } from "../apps/api/src/companion/quick";
import { pool } from "../packages/database";

const url = new URL(String(process.env.DATABASE_URL));
if (
  url.host !== "127.0.0.1:55491" ||
  !["/atlas_e2e_p11b", "/atlas_e2e_d10"].includes(url.pathname) ||
  url.search ||
  url.hash
)
  throw new Error("Only the isolated preview is supported");
const { TOKENIZER, GGUF, TOKEN_LIB } = process.env;
if (!TOKENIZER || !GGUF) throw new Error("Set TOKENIZER and GGUF");
function count(input: string) {
  const r = spawnSync(
    String(TOKENIZER),
    ["-m", String(GGUF), "--offline", "--stdin", "--no-bos", "--no-parse-special", "--show-count", "--ids"],
    {
      input,
      encoding: "utf8",
      timeout: 30000,
      env: { CUDA_VISIBLE_DEVICES: "", LD_LIBRARY_PATH: TOKEN_LIB ?? "" },
    },
  );
  const n = /Total number of tokens:\s*(\d+)/.exec(r.stdout + r.stderr);
  if (r.status !== 0 || !n) throw new Error("Offline tokenizer failed");
  return Number(n[1]);
}
try {
  const { owner, v } = (
    await pool.query(
      `select id as owner, (select v from publication limit 1) as v from "user" where email='p10a-fresh@atlas.invalid'`,
    )
  ).rows[0];
  const start = performance.now();
  const found = await lookUp(owner, v, "What does meticulous mean?");
  console.log({ dictionaryHit: Boolean(found), ms: Math.round(performance.now() - start) });
  for (const [task, message] of [
    ["grammar", "Explain the difference between fewer and less."],
    ["textbook", "Explain the contrast in this paragraph."],
    ["reading", "Why is the answer to question 12 false?"],
    ["practice", "Suggest similar writing practice questions about education."],
  ]) {
    const privatePage = task === "textbook";
    const t = performance.now();
    const built = await compose({
      authority: { owner, subject: owner, cloudConsent: false, localOnly: true },
      external: false,
      message,
      v,
      history: [],
      context: privatePage
        ? {
            card: {
              type: "textbook",
              id: "synthetic",
              label: "Example",
              detail: null,
              href: null,
              localOnly: true,
              suggestions: [],
            },
            evidence: [
              {
                id: "synthetic",
                title: "Example",
                kind: "textbook",
                standing: "verified_source",
                locator: "p. 1",
                visibility: "local",
                href: null,
                content: "Most plants grew quickly. In contrast, the oak grew slowly.",
              },
            ],
            topic: "contrast",
            skill: null,
          }
        : null,
    });
    const ms = Math.round(performance.now() - t);
    const input = [
      built.system,
      ...built.messages.flatMap((m) => m.parts.map((p) => (p.kind === "text" ? p.text : ""))),
    ].join("\n");
    console.log({
      task,
      ms,
      sources: built.sources.length,
      offered: built.questions.length,
      tokens: count(input),
    });
  }
} finally {
  await pool.end();
}
