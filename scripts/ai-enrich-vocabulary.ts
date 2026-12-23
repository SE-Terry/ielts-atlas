// Incremental, budget-aware vocabulary enrichment (separate unverified layer; BlackTim entries
// and WordNet senses are never modified). Learners' review-deck words first, then entries with
// several candidate senses. Yields to assessments: stops when local assessment work is waiting.
// Usage: node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-enrich-vocabulary.ts [--limit 10] [--provider local|gemini]
import { aiConfig, createProviders, generateStructured, metered } from "../packages/ai";
import { ENRICHMENT_PROMPT_VERSION, enrichment, enrichmentMessages, entryWithCandidates, validateEnrichment } from "../packages/ai/enrichment";
import { LocalBusy } from "../packages/ai/workload";
import { pool, rows, sql } from "../packages/database";

const args = process.argv.slice(2);
const limit = Number(args.includes("--limit") ? args[args.indexOf("--limit") + 1] : 10);
const which = (args.includes("--provider") ? args[args.indexOf("--provider") + 1] : "local") as "local" | "gemini";
const config = aiConfig();
// Separately controlled (Phase 5.1): runs only when enrichment is switched on, in small
// batches. Larger batches need --allow-large; Gemini needs an explicit --provider gemini and
// is metered against the same daily and monthly caps as assessments.
if (!config.AI_VOCABULARY_ENRICHMENT_ENABLED) throw new Error("AI_VOCABULARY_ENRICHMENT_ENABLED is false: enrichment is switched off");
if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit must be a positive whole number");
if (limit > 50 && !args.includes("--allow-large")) throw new Error("Batches over 50 entries need --allow-large (estimate the time or cost first)");
const providers = createProviders({ ...config, AI_ENABLED: true });
const p = providers[which];
if (!p) throw new Error(`${which} is not configured`);
const provider = metered(config, p.provider, p.limiter, { purpose: "enrichment", owner: null, jobId: null });

const todo = await rows<{ id: string }>(sql`
  select v.id from vocabulary v join publication pub on pub.v = v.v
  where v.status <> 'exact_match' and not exists (select 1 from vocabulary_enrichments e where e.entry = v.id)
  order by exists (select 1 from cards c where c.id = v.id) desc, (v.status = 'multiple_candidates') desc, v.level, v.word
  limit ${limit}`);
let done = 0;
for (const { id } of todo) {
  const [{ busy }] = await rows<{ busy: boolean }>(sql`select exists(select 1 from assessment_runs where provider = 'local' and status in ('pending','running','retry_scheduled')) busy`);
  if (which === "local" && busy) {
    console.log("Assessments are waiting for the local model: stopping (enrichment has the lowest priority).");
    break;
  }
  const found = await entryWithCandidates(id);
  if (!found) continue;
  const t = Date.now();
  try {
    const { system, messages } = enrichmentMessages(found.entry, found.candidates);
    const r = await generateStructured(provider, { purpose: "enrichment", system, messages, maxOutputTokens: 900, model: which === "gemini" ? config.GEMINI_FAST_MODEL : config.LOCAL_AI_MODEL }, enrichment, 1);
    const v = validateEnrichment(found.entry, found.candidates, r.value);
    const [{ next }] = await rows<{ next: number }>(sql`select coalesce(max(version), 0) + 1 next from vocabulary_enrichments where entry = ${id}`);
    await rows(sql`insert into vocabulary_enrichments(entry, version, status, chosen_sense, confidence, payload, provider, model, prompt_version)
      values(${id}, ${next}, ${v.status}, ${v.chosenSense}, ${r.value.confidence}, ${JSON.stringify(v.payload)}, ${which}, ${r.model}, ${ENRICHMENT_PROMPT_VERSION})`);
    done++;
    console.log(`${found.entry.word} (${found.entry.status}, ${found.candidates.length} candidates): ${v.status}, confidence ${r.value.confidence}, ${Math.round((Date.now() - t) / 1000)}s`);
  } catch (e) {
    if (e instanceof LocalBusy) {
      console.log("The local model is busy. Stopping enrichment so learners can go first.");
      break;
    }
    console.log(`${found.entry.word}: failed: ${String(e).slice(0, 160)}`);
  }
}
console.log(`enriched ${done} of ${todo.length}`);
await pool.end();
