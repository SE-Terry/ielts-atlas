// Retrieval evaluation: keyword search vs hybrid (keyword + local embeddings) on paraphrased,
// learner-style queries. Relevance is judged from metadata, not by a model:
//  - criterion queries: a hit is relevant if it is tagged with the target criterion;
//  - vocabulary queries: a hit is relevant if its headword is one of the expected words.
// Usage: DATABASE_URL=<db> node --env-file=.env --env-file-if-exists=.env.ai --import tsx scripts/ai-retrieval-eval.ts [out.json]
import { writeFileSync } from "node:fs";
import { aiConfig, embeddingOptions } from "../packages/ai";
import { type Profile, search, searchProfile, useEmbeddings } from "../packages/ai/retrieval";
import { pool, rows, sql } from "../packages/database";

type Case = { q: string; criterion?: string; words?: string[]; skill?: string };
const writing = ["band_descriptor", "key_criteria", "examiner_script", "phrase", "teaching_guide", "scoring_guide"] as const;
const cases: Case[] = [
  { q: "how do I connect my paragraphs so the essay flows", criterion: "coherence_cohesion", skill: "writing" },
  { q: "using linking words too much", criterion: "coherence_cohesion", skill: "writing" },
  { q: "my essay does not answer the question properly", criterion: "task_response", skill: "writing" },
  { q: "should I give my opinion clearly from start to end", criterion: "task_response", skill: "writing" },
  { q: "using more advanced and less common words", criterion: "lexical_resource", skill: "writing" },
  { q: "spelling mistakes and wrong word forms", criterion: "lexical_resource", skill: "writing" },
  { q: "mixing simple and complex sentences without errors", criterion: "grammatical_range_accuracy", skill: "writing" },
  { q: "describing the main trends in a chart overview", criterion: "task_achievement", skill: "writing" },
  { q: "speaking smoothly without stopping to think", criterion: "fluency_coherence", skill: "speaking" },
  { q: "is my accent a problem for the score", criterion: "pronunciation", skill: "speaking" },
  { q: "stress and intonation when talking", criterion: "pronunciation", skill: "speaking" },
  { q: "a word for extremely happy", words: ["elated", "ecstatic", "euphoric", "overjoyed", "jubilant", "exultant", "rapturous", "blissful", "delighted", "thrilled"] },
  { q: "a word meaning to make something worse", words: ["exacerbate", "aggravate", "worsen", "intensify", "compound", "deteriorate", "exasperate"] },
  { q: "word for a person who cannot be trusted", words: ["untrustworthy", "unreliable", "treacherous", "deceitful", "dishonest", "shifty", "duplicitous", "fickle"] },
  { q: "verb for reducing pollution or harm", words: ["mitigate", "alleviate", "reduce", "curb", "lessen", "diminish", "abate", "minimize", "minimise", "palliate"] },
  { q: "something that happens every year", words: ["annual", "yearly", "annually", "perennial"] },
  { q: "to stop something from happening", words: ["prevent", "avert", "forestall", "preclude", "stop", "deter", "obviate", "thwart", "hinder"] },
  { q: "very old and no longer used", words: ["obsolete", "outdated", "antiquated", "archaic", "outmoded", "defunct", "superannuated", "old-fashioned"] },
];

async function judge(ids: string[], c: Case) {
  if (!ids.length) return [];
  const meta = await rows<{ id: string; criteria: string[] | null; title: string }>(
    sql`select id, criteria, title from knowledge_chunks where id = any(${`{${ids.join(",")}}`}::text[])`,
  );
  const byId = new Map(meta.map((m) => [m.id, m]));
  return ids.map((id) => {
    const m = byId.get(id);
    if (!m) return false;
    if (c.criterion) return (m.criteria ?? []).includes(c.criterion);
    // Dictionary titles list the sense's synonyms: "annually, each year, every year, yearly".
    const lemmas = m.title.toLowerCase().split(",").map((w) => w.trim());
    return lemmas.some((w) => (c.words ?? []).includes(w));
  });
}

type Mode = "keyword" | "hybrid" | "profile:assessment_feedback" | "profile:general_tutor" | "profile:vocabulary";
async function run(label: Mode) {
  const per: { q: string; p5: number; hit: boolean; ms: number; top: string[] }[] = [];
  for (const c of cases) {
    const t = performance.now();
    const base = c.criterion ? { skill: c.skill, kinds: [...writing], external: false } : { kinds: ["dictionary_sense" as const], external: false };
    const per1 = c.criterion ? 2 : 1;
    let hits: Awaited<ReturnType<typeof search>>;
    if (label === "keyword") hits = await search(c.q, base, 5, per1, { weights: { keyword: 1, meaning: 0 } });
    else if (label === "hybrid") hits = await search(c.q, base, 5, per1);
    else {
      const profile = label.split(":")[1] as Profile;
      // Criterion questions go to the guidance profiles; word questions to the vocabulary profile.
      const which: Profile = c.words ? "vocabulary" : profile === "vocabulary" ? "general_tutor" : profile;
      hits = await searchProfile(which, c.q, { skill: c.skill, external: which === "general_tutor" }, 5);
    }
    const ms = Math.round(performance.now() - t);
    const rel = await judge(hits.map((h) => h.id), c);
    per.push({ q: c.q, p5: rel.filter(Boolean).length / 5, hit: rel.some(Boolean), ms, top: hits.slice(0, 3).map((h) => h.title.slice(0, 40)) });
  }
  const mean = (f: (x: (typeof per)[number]) => number) => Math.round((per.reduce((a, x) => a + f(x), 0) / per.length) * 100) / 100;
  const group = (pred: (c: Case) => boolean) => per.filter((_, i) => pred(cases[i]));
  const summary = {
    label,
    precisionAt5: mean((x) => x.p5),
    hitAt5: mean((x) => (x.hit ? 1 : 0)),
    criterionHitAt5: Math.round((group((c) => Boolean(c.criterion)).filter((x) => x.hit).length / group((c) => Boolean(c.criterion)).length) * 100) / 100,
    vocabularyHitAt5: Math.round((group((c) => Boolean(c.words)).filter((x) => x.hit).length / group((c) => Boolean(c.words)).length) * 100) / 100,
    medianMs: per.map((x) => x.ms).sort((a, b) => a - b)[Math.floor(per.length / 2)],
  };
  return { summary, per };
}

const options = embeddingOptions({ ...aiConfig(), EMBEDDINGS_ENABLED: true });
useEmbeddings(options);
await search("warm up", { external: false }, 1); // load the vector index once
const [missing] = await rows<{ n: number }>(sql`select count(*)::int n from knowledge_chunks k where not exists (select 1 from knowledge_embeddings e where e.chunk_id = k.id)`);
const modes: Mode[] = ["keyword", "hybrid", "profile:assessment_feedback", "profile:general_tutor"];
const results: Record<string, Awaited<ReturnType<typeof run>>> = {};
for (const m of modes) results[m] = await run(m);
const result = { at: new Date().toISOString(), cases: cases.length, chunksWithoutVectors: missing.n, results };
console.log("chunks without vectors:", missing.n);
console.table(Object.fromEntries(modes.map((m) => [m, results[m].summary])));
for (let i = 0; i < cases.length; i++) console.log(modes.map((m) => (results[m].per[i].hit ? "+" : "-")).join(""), cases[i].q, "|", results["profile:general_tutor"].per[i].top.join("; "));
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(result, null, 1));
await pool.end();
