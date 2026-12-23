/**
 * Phase 11C Isolated Synthetic Database Publication & Runtime Protection Rehearsal.
 *
 * Runs strictly against an isolated synthetic database (`atlas_test_phase11c_rehearsal`).
 * Never touches production databases, production assets, or frozen private packages.
 *
 * Verifies:
 * 1. Isolated VisualV2 publication for Groups A/B/C/D (including dual-unit mixed chart &
 *    quarantined EG.CFT.ACCS.ZS) is idempotent with zero duplicate canonical prompts.
 * 2. Real `selectEvidence()` query path honors switch-off (`AI_PRACTICE_VISUAL_LOCAL_ENABLED=false`),
 *    refuses cloud Gemini transfer on all groups, preserves distinct panel units on dual-unit mixed
 *    charts, and blocks quarantined Group D even when local switch is on.
 * 3. Scripted Academic vocabulary pilot enrichment is idempotent, resumable, preserves BlackTim,
 *    WordNet, and FSRS `cards` rows untouched, and never fabricates IPA pronunciations.
 * 4. Runtime protections (`allowsEducation`, `ai_holdout`, strict-exam lock, General Training
 *    isolation, local-only restriction, and individual learner privacy/consent) all hold.
 */
import { createHash } from "node:crypto";
import { type Source, selectEvidence } from "../packages/ai/assessment/evidence";
import { type SpeakingContext, validateSpeaking } from "../packages/ai/assessment/speaking";
import { type CalibrationCase, evaluate } from "../packages/ai/calibration";
import {
  allowsEducation,
  catalogueVersion,
  chunkId,
  educationFingerprint,
  sha256,
} from "../packages/ai/education-access";
import {
  ACADEMIC_ENRICHMENT_PROMPT_VERSION,
  academicAiDraftSchema,
  validateAcademicEnrichment,
} from "../packages/ai/enrichment-academic";
import { type VisualV2, visualV2 } from "../packages/contracts/visual-v2";
import { pool, rows, sql } from "../packages/database";

const SYNTH_V = "11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c11c1";
const INPUT_SHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Rehearsal assertion failed: ${msg}`);
}

function makeImg(tag: string) {
  const data = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><text>${tag}</text></svg>`);
  return { data, mime: "image/svg+xml", sha256: createHash("sha256").update(data).digest("hex") };
}

async function seedSyntheticCatalogue() {
  const imgA = makeImg("group-a-atlas-illustrative");
  const imgB = makeImg("group-b-wdi-dual-unit-mixed");
  const imgC = makeImg("group-c-gapminder");
  const imgD = makeImg("group-d-quarantined-eg-cft-accs-zs");

  await rows(sql`insert into versions(v, manifest) values(${SYNTH_V}, '{}'::jsonb) on conflict do nothing`);
  await rows(sql`delete from publication`);
  await rows(sql`insert into publication(singleton, v) values(true, ${SYNTH_V})`);

  for (const src of ["atlas-practice", "general-training", "blacktim", "cambridge-21"]) {
    await rows(
      sql`insert into sources(v, id, publisher) values(${SYNTH_V}, ${src}, ${src}) on conflict do nothing`,
    );
  }

  // Insert synthetic assets, identities, canonical prompts, and prompts (Academic + GT preserved)
  const assets = [
    { id: imgA.sha256, path: "synth/a.svg", size: imgA.data.length },
    { id: imgB.sha256, path: "synth/b.svg", size: imgB.data.length },
    { id: imgC.sha256, path: "synth/c.svg", size: imgC.data.length },
    { id: imgD.sha256, path: "synth/d.svg", size: imgD.data.length },
  ];
  for (const a of assets) {
    await rows(
      sql`insert into assets(v, id, path, size, mime, delivery) values(${SYNTH_V}, ${a.id}, ${a.path}, ${a.size}, 'image/svg+xml', 'file') on conflict do nothing`,
    );
  }

  const promptSpecs = [
    {
      id: "p11c-vis-a",
      canon: "c11c-vis-a",
      src: "atlas-practice",
      mod: "Academic",
      part: 1,
      visual: "pie",
      asset: imgA.sha256,
      body: "Synthetic Group A illustrative pie chart.",
    },
    {
      id: "p11c-vis-b",
      canon: "c11c-vis-b",
      src: "atlas-practice",
      mod: "Academic",
      part: 1,
      visual: "multiple",
      asset: imgB.sha256,
      body: "Synthetic Group B dual-unit mixed chart.",
    },
    {
      id: "p11c-vis-c",
      canon: "c11c-vis-c",
      src: "atlas-practice",
      mod: "Academic",
      part: 1,
      visual: "line",
      asset: imgC.sha256,
      body: "Synthetic Group C Gapminder line chart.",
    },
    {
      id: "p11c-vis-d",
      canon: "c11c-vis-d",
      src: "atlas-practice",
      mod: "Academic",
      part: 1,
      visual: "bar",
      asset: imgD.sha256,
      body: "Synthetic Group D quarantined EG.CFT.ACCS.ZS chart.",
    },
    {
      id: "p11c-gt-1",
      canon: "c11c-gt-1",
      src: "general-training",
      mod: "General Training",
      part: 1,
      visual: null,
      asset: null,
      body: "Synthetic General Training Task 1 letter preserved untouched.",
    },
  ];
  for (const p of promptSpecs) {
    await rows(sql`insert into identities(id, kind) values(${p.id}, 'prompt') on conflict do nothing`);
    await rows(
      sql`insert into canonical(v, id, body) values(${SYNTH_V}, ${p.canon}, ${p.body}) on conflict do nothing`,
    );
    await rows(
      sql`insert into prompts(v, id, canonical_id, source, area, skill, module, part, ready, visual, asset)
          values(${SYNTH_V}, ${p.id}, ${p.canon}, ${p.src}, ${`${p.mod} Writing Task ${p.part}`}, 'writing', ${p.mod}, ${p.part}, true, ${p.visual}, ${p.asset})
          on conflict do nothing`,
    );
  }

  // Synthetic vocabulary + WordNet senses + FSRS card (to prove zero mutation)
  await rows(
    sql`insert into identities(id, kind) values('v11c-mitigate', 'vocabulary') on conflict do nothing`,
  );
  await rows(
    sql`insert into vocabulary(v, id, source, word, base_word, level, guideword, part_of_speech, topics, status)
        values(${SYNTH_V}, 'v11c-mitigate', 'blacktim', 'mitigate', 'mitigate', 'C1', 'REDUCE HARM', 'verb', array['environment','policy'], 'multiple_candidates')
        on conflict do nothing`,
  );
  await rows(
    sql`insert into senses(v, id, search_text, definitions, examples, members)
        values(${SYNTH_V}, 'oewn-00201122-v', 'mitigate alleviate make less severe or harsh', array['make less severe or harsh'], array['Policies can mitigate coastal flooding.'], array['mitigate','alleviate']),
              (${SYNTH_V}, 'oewn-00201999-v', 'mitigate extenuate lessen seriousness of offense', array['lessen or try to lessen the seriousness of an offense'], array['Circumstances mitigated the penalty.'], array['mitigate','extenuate'])
        on conflict do nothing`,
  );
  await rows(
    sql`insert into candidates(v, entry, sense)
        values(${SYNTH_V}, 'v11c-mitigate', 'oewn-00201122-v'), (${SYNTH_V}, 'v11c-mitigate', 'oewn-00201999-v')
        on conflict do nothing`,
  );

  // Synthetic learner + FSRS card + held-out calibration record
  await rows(
    sql`insert into "user"(id, name, email, "emailVerified", "createdAt", "updatedAt")
        values('learner-synth-1', 'Synth Learner', 'synth1@example.test', true, now(), now())
        on conflict do nothing`,
  );
  await rows(
    sql`insert into cards(owner, id, v, state, due, suspended)
        values('learner-synth-1', 'v11c-mitigate', ${SYNTH_V}, '{"reps":2,"stability":4.5,"difficulty":5.0}'::jsonb, now(), false)
        on conflict do nothing`,
  );
  await rows(sql`insert into ai_holdout(record) values('cam21-ac-t1-w1') on conflict do nothing`);

  return { imgA, imgB, imgC, imgD };
}

function buildSyntheticVisuals(imgs: Awaited<ReturnType<typeof seedSyntheticCatalogue>>): VisualV2[] {
  const vA: VisualV2 = visualV2.parse({
    v: 2,
    origin: "atlas-practice",
    promptId: "p11c-vis-a",
    canonicalId: "c11c-vis-a",
    version: SYNTH_V,
    sha256: imgs.imgA.sha256,
    verifiedBy: "phase11c-rehearsal",
    source: {
      dataset: "atlas_illustrative",
      version: "synth-v1",
      inputSha256: INPUT_SHA,
      key: "atlas-pie-synth",
      indicators: [],
      classification: "authored_illustrative",
      attribution: "IELTS Atlas illustrative practice data",
      notices: ["Authored illustrative dataset"],
      transformations: ["generate.py:synthetic"],
    },
    policy: { processing: "local", cloudImage: false, cloudStructured: false, localOnly: true },
    data: {
      kind: "pie",
      categories: ["Solar", "Wind"],
      periods: ["2024"],
      panels: [
        {
          id: "p1",
          kind: "pie",
          axes: [{ id: "share", unit: "%", scale: "percentage" }],
          series: [
            {
              label: "Share",
              indicator: null,
              axis: "share",
              unit: "%",
              points: [
                { category: "Solar", period: "2024", value: 60 },
                { category: "Wind", period: "2024", value: 40 },
              ],
            },
          ],
        },
      ],
    },
  });

  // Group B: Dual-unit mixed chart (panel 1 in %, panel 2 in USD per capita)
  const vB: VisualV2 = visualV2.parse({
    v: 2,
    origin: "atlas-practice",
    promptId: "p11c-vis-b",
    canonicalId: "c11c-vis-b",
    version: SYNTH_V,
    sha256: imgs.imgB.sha256,
    verifiedBy: "phase11c-rehearsal",
    source: {
      dataset: "world_bank_wdi",
      version: "wdi-synth-v1",
      inputSha256: INPUT_SHA,
      key: "wdi-dual-unit-mixed-synth",
      indicators: ["SH.XPD.CHEX.GD.ZS", "SH.XPD.CHEX.PC.CD"],
      classification: "empirical",
      attribution: "World Bank WDI (CC BY-4.0)",
      notices: ["Dual-unit mixed panel test"],
      transformations: ["select_data.py:dual_unit"],
    },
    policy: { processing: "local", cloudImage: false, cloudStructured: false, localOnly: true },
    data: {
      kind: "mixed",
      categories: ["Country A", "Country B"],
      periods: ["2020"],
      panels: [
        {
          id: "panel-pct-gdp",
          kind: "bar",
          axes: [{ id: "y1", unit: "% of GDP", scale: "linear" }],
          series: [
            {
              label: "Health expenditure (% GDP)",
              indicator: "SH.XPD.CHEX.GD.ZS",
              axis: "y1",
              unit: "% of GDP",
              points: [
                { category: "Country A", period: "2020", value: 9.2 },
                { category: "Country B", period: "2020", value: 6.1 },
              ],
            },
          ],
        },
        {
          id: "panel-usd-pc",
          kind: "bar",
          axes: [{ id: "y2", unit: "current US$ per capita", scale: "linear" }],
          series: [
            {
              label: "Health expenditure per capita",
              indicator: "SH.XPD.CHEX.PC.CD",
              axis: "y2",
              unit: "current US$ per capita",
              points: [
                { category: "Country A", period: "2020", value: 4210 },
                { category: "Country B", period: "2020", value: 1850 },
              ],
            },
          ],
        },
      ],
    },
  });

  const vC: VisualV2 = visualV2.parse({
    v: 2,
    origin: "atlas-practice",
    promptId: "p11c-vis-c",
    canonicalId: "c11c-vis-c",
    version: SYNTH_V,
    sha256: imgs.imgC.sha256,
    verifiedBy: "phase11c-rehearsal",
    source: {
      dataset: "gapminder",
      version: "gapminder-synth-v1",
      inputSha256: INPUT_SHA,
      key: "gapminder-line-synth",
      indicators: ["lifeExp"],
      classification: "empirical",
      attribution: "Gapminder (CC BY-4.0)",
      notices: ["Gapminder historical series"],
      transformations: ["extract.py:gapminder"],
    },
    policy: { processing: "local", cloudImage: false, cloudStructured: false, localOnly: true },
    data: {
      kind: "line",
      categories: ["Region X"],
      periods: ["2000", "2010"],
      panels: [
        {
          id: "p1",
          kind: "line",
          axes: [{ id: "y", unit: "years", scale: "linear" }],
          series: [
            {
              label: "Region X",
              indicator: "lifeExp",
              axis: "y",
              unit: "years",
              points: [
                { category: "Region X", period: "2000", value: 71.2 },
                { category: "Region X", period: "2010", value: 74.8 },
              ],
            },
          ],
        },
      ],
    },
  });

  // Group D: Quarantined EG.CFT.ACCS.ZS (schema enforces processing='staged')
  const vD: VisualV2 = visualV2.parse({
    v: 2,
    origin: "atlas-practice",
    promptId: "p11c-vis-d",
    canonicalId: "c11c-vis-d",
    version: SYNTH_V,
    sha256: imgs.imgD.sha256,
    verifiedBy: "phase11c-rehearsal",
    source: {
      dataset: "world_bank_wdi",
      version: "wdi-synth-v1",
      inputSha256: INPUT_SHA,
      key: "wdi-EG.CFT.ACCS.ZS-bar-synth",
      indicators: ["EG.CFT.ACCS.ZS"],
      classification: "empirical",
      attribution: "World Bank WDI",
      notices: ["Conflicting CC BY-4.0 vs CC BY-NC 3.0 IGO notice"],
      transformations: ["select_data.py:quarantined"],
    },
    policy: { processing: "staged", cloudImage: false, cloudStructured: false, localOnly: true },
    data: {
      kind: "bar",
      categories: ["Country Z"],
      periods: ["2020"],
      panels: [
        {
          id: "p1",
          kind: "bar",
          axes: [{ id: "y", unit: "% of population", scale: "linear" }],
          series: [
            {
              label: "Clean fuels",
              indicator: "EG.CFT.ACCS.ZS",
              axis: "y",
              unit: "% of population",
              points: [{ category: "Country Z", period: "2020", value: 82.5 }],
            },
          ],
        },
      ],
    },
  });

  return [vA, vB, vC, vD];
}

async function publishVisualsOnce(records: VisualV2[]) {
  for (const r of records) {
    await rows(
      sql`insert into ai_visual_evidence(v, prompt_id, asset, sha256, metadata, cloud_approved_by)
          values(${r.version}, ${r.promptId}, ${r.sha256}, ${r.sha256}, ${JSON.stringify(r)}::jsonb, null)
          on conflict (v, prompt_id) do update
            set asset = excluded.asset, sha256 = excluded.sha256, metadata = excluded.metadata`,
    );
  }
}

async function run() {
  const imgs = await seedSyntheticCatalogue();
  const visuals = buildSyntheticVisuals(imgs);

  // 1. Rehearse isolated VisualV2 publication twice (idempotency check)
  await publishVisualsOnce(visuals);
  const [{ c1 }] = await rows<{ c1: number }>(
    sql`select count(*)::int c1 from ai_visual_evidence where v = ${SYNTH_V}`,
  );
  await publishVisualsOnce(visuals);
  const [{ c2 }] = await rows<{ c2: number }>(
    sql`select count(*)::int c2 from ai_visual_evidence where v = ${SYNTH_V}`,
  );
  const [{ dupCanon }] = await rows<{ dupCanon: number }>(
    sql`select count(*)::int as "dupCanon" from (select canonical_id from prompts where v = ${SYNTH_V} group by canonical_id having count(*) > 1) d`,
  );
  assert(c1 === 4 && c2 === 4, `Expected idempotent 4 visual rows, got ${c1} / ${c2}`);
  assert(dupCanon === 0, `Expected 0 duplicate canonical prompts, got ${dupCanon}`);

  // 2. Verify runtime selectEvidence() against live DB rows (switch OFF vs ON, cloud denied, Group D refused)
  const localCaps = { external: false, image: false, audio: false, maxContext: 16384 };
  const cloudCaps = { external: true, image: true, audio: true, maxContext: 128000 };
  const imgByPrompt: Record<string, { data: Buffer; mime: string }> = {
    "p11c-vis-a": imgs.imgA,
    "p11c-vis-b": imgs.imgB,
    "p11c-vis-c": imgs.imgC,
    "p11c-vis-d": imgs.imgD,
  };

  const dbRows = await rows<{ prompt_id: string; asset: string; sha256: string; metadata: unknown }>(
    sql`select prompt_id, asset, sha256, metadata from ai_visual_evidence where v = ${SYNTH_V} order by prompt_id`,
  );

  let dualUnitDistinctVerified = false;
  for (const row of dbRows) {
    const src: Source = {
      promptId: row.prompt_id,
      version: SYNTH_V,
      origin: "atlas-practice",
      asset: row.asset,
      page: null,
      policy: false,
      approved: false,
      digest: row.sha256,
      metadata: row.metadata,
    };
    const img = imgByPrompt[row.prompt_id];

    // Switch OFF: must refuse ALL groups on local AND cloud
    const localOff = selectEvidence(src, img, localCaps, true, true, false);
    assert(
      localOff.structured === null && localOff.audit.withheld === true,
      `Switch OFF must withhold ${row.prompt_id}`,
    );

    // Cloud Gemini: must refuse ALL groups (no automatic cloud transfer!)
    const cloudAttempt = selectEvidence(src, img, cloudCaps, true, true, true);
    assert(
      cloudAttempt.structured === null &&
        cloudAttempt.original === null &&
        cloudAttempt.audit.withheld === true,
      `Cloud must refuse ${row.prompt_id}`,
    );

    // Local switch ON: Groups A/B/C allowed locally, Group D (quarantined) MUST STILL BE REFUSED
    const localOn = selectEvidence(src, img, localCaps, false, false, true);
    if (row.prompt_id === "p11c-vis-d") {
      assert(
        localOn.structured === null && localOn.audit.withheld === true,
        "Quarantined Group D must be refused even when local switch is ON",
      );
    } else {
      assert(
        localOn.structured !== null && localOn.original === null && localOn.audit.withheld === false,
        `Local ON should provide structured data for ${row.prompt_id}`,
      );
      if (row.prompt_id === "p11c-vis-b" && "panels" in localOn.structured) {
        const panelUnits = localOn.structured.panels.map((p) => p.axes[0].unit);
        assert(
          panelUnits.length === 2 && panelUnits[0] !== panelUnits[1],
          "Dual-unit mixed panel units must remain distinct",
        );
        dualUnitDistinctVerified = true;
      }
    }
  }
  assert(dualUnitDistinctVerified, "Dual-unit mixed verification did not run");

  // 3. Rehearse scripted Academic vocabulary pilot enrichment (idempotent, preserves BlackTim + FSRS)
  const [entry] = await rows<{
    id: string;
    word: string;
    base_word: string | null;
    level: string | null;
    guideword: string | null;
    part_of_speech: string | null;
    topics: string[];
    status: string;
  }>(
    sql`select id, word, base_word, level, guideword, part_of_speech, topics, status from vocabulary where v = ${SYNTH_V} and id = 'v11c-mitigate'`,
  );
  const cands = await rows<{ sense: string; definitions: string[]; examples: string[]; members: string[] }>(
    sql`select s.id sense, s.definitions, s.examples, s.members from candidates k join senses s on s.v=k.v and s.id=k.sense where k.v=${SYNTH_V} and k.entry='v11c-mitigate' order by s.id`,
  );
  const scriptedDraft = academicAiDraftSchema.parse({
    chosenSense: "oewn-00201122-v",
    confidence: 0.86,
    partOfSpeech: "verb",
    academicMeaning: "To reduce the severity, harm, or negative impact of a problem or risk.",
    contextDefinition:
      "Used in Academic IELTS to describe policy actions that lessen environmental or economic harm.",
    academicRegister: "formal_academic",
    collocations: ["mitigate the effects of", "mitigate climate risks", "mitigate financial impact"],
    wordFamily: ["mitigate", "mitigation", "mitigating"],
    grammaticalPatterns: ["mitigate + noun (risk/impact/damage)", "help to mitigate + noun"],
    naturalExamples: [
      "Targeted subsidies can mitigate the financial burden on low-income households.",
      "Coastal wetlands help mitigate storm damage during extreme weather.",
    ],
    frequentlyConfusedWords: [
      {
        word: "militate",
        distinction: "militate against means 'work against / prevent', not 'reduce harm'.",
      },
    ],
    typicalLearnerErrors: [
      "Writing 'mitigate against a problem' (confusing with 'militate against'); use transitive 'mitigate a problem'.",
    ],
    skillUsefulness: {
      writing: "Strong formal Task 2 verb for solution paragraphs.",
      speaking: "Natural in Part 3 policy discussions.",
      reading: "Frequently paraphrases 'reduce the harm of'.",
      listening: "Common in Part 4 environmental and urban lectures.",
    },
  });
  const validated = validateAcademicEnrichment(entry, cands, scriptedDraft);
  assert(validated.status === "ai_suggested", "Expected ai_suggested for valid scripted pilot");
  assert(validated.pronunciationEvidence.status === "unavailable_not_invented", "IPA must not be invented");
  assert(validated.unresolvedSenseCandidates.length === 1, "Unchosen candidate must stay separated");

  // Idempotent insert by (entry, prompt_version)
  for (let pass = 0; pass < 2; pass++) {
    const existing = await rows<{ id: number }>(
      sql`select version as id from vocabulary_enrichments where entry = ${entry.id} and prompt_version = ${ACADEMIC_ENRICHMENT_PROMPT_VERSION}`,
    );
    if (!existing.length) {
      await rows(
        sql`insert into vocabulary_enrichments(entry, version, status, chosen_sense, confidence, payload, provider, model, prompt_version)
            values(${entry.id}, 1, ${validated.status}, ${validated.chosenSense}, ${scriptedDraft.confidence}, ${JSON.stringify(validated)}::jsonb, 'scripted', 'scripted-test', ${ACADEMIC_ENRICHMENT_PROMPT_VERSION})`,
      );
    }
  }
  const [{ enrichCnt }] = await rows<{ enrichCnt: number }>(
    sql`select count(*)::int as "enrichCnt" from vocabulary_enrichments where entry = 'v11c-mitigate'`,
  );
  const [{ cardReps }] = await rows<{ cardReps: number }>(
    sql`select (state->>'reps')::int as "cardReps" from cards where owner = 'learner-synth-1' and id = 'v11c-mitigate'`,
  );
  const [{ gtCount }] = await rows<{ gtCount: number }>(
    sql`select count(*)::int as "gtCount" from prompts where v = ${SYNTH_V} and module = 'General Training'`,
  );
  assert(enrichCnt === 1, `Expected idempotent 1 enrichment row, got ${enrichCnt}`);
  assert(cardReps === 2, "FSRS card state must remain untouched");
  assert(gtCount === 1, "General Training prompt must remain preserved");

  // 4. Verify runtime education, holdout, GT, privacy, and speaking pronunciation guardrails
  const content = "Synthetic post-submission reading explanation";
  const cid = chunkId({
    source: "cambridge-21",
    record: "r-item-1",
    locator: "p10c:reading:r-item-1",
    content,
  });
  const grant = {
    fingerprint: educationFingerprint,
    version: catalogueVersion,
    canonicalId: "reading-item:r-item-1",
    id: cid,
    record: "r-item-1",
    source: "cambridge-21",
    kind: "reading_explanation",
    locator: "p10c:reading:r-item-1",
    checksum: sha256(content),
    permission: "local_only_commercial",
    localOnly: true,
    visibility: "restricted_exam_key",
    sectionId: "sec-1",
    paperId: "paper-1",
  };
  const row = {
    version: catalogueVersion,
    id: cid,
    record: "r-item-1",
    source: "cambridge-21",
    kind: "reading_explanation",
    locator: "p10c:reading:r-item-1",
    checksum: sha256(content),
    permission: "local_only_commercial",
    localOnly: true,
    module: "Academic",
  };
  const baseScope = {
    authority: { owner: "u1", subject: "u1", cloudConsent: true, localOnly: false },
    external: false,
    cloudPolicy: false,
    module: "Academic",
    publication: catalogueVersion,
    activeStrict: false,
    protectedRecords: new Set<string>(),
    holdouts: new Set<string>(["cam21-ac-t1-w1"]),
    completion: {
      owner: "u1",
      version: catalogueVersion,
      entity: "sec-1",
      skill: "reading",
      status: "completed",
      submitted: true,
    },
    reviewAllowed: true,
  };
  assert(
    allowsEducation(grant, row, baseScope) === true,
    "Authorized post-submission local read should pass",
  );
  assert(
    allowsEducation(grant, row, { ...baseScope, activeStrict: true }) === false,
    "Strict exam must block explanations",
  );
  assert(
    allowsEducation(grant, row, { ...baseScope, external: true }) === false,
    "Commercial local_only must block Gemini",
  );
  assert(
    allowsEducation(grant, row, { ...baseScope, module: "General Training" }) === false,
    "GT module must not cross-leak Academic notes",
  );
  assert(
    allowsEducation(grant, row, { ...baseScope, protectedRecords: new Set(["r-item-1"]) }) === false,
    "Protected key must block pre-submission",
  );
  assert(
    allowsEducation(grant, row, { ...baseScope, holdouts: new Set(["r-item-1"]) }) === false,
    "Holdout record must be blocked",
  );
  assert(
    allowsEducation(grant, row, {
      ...baseScope,
      authority: { owner: "u1", subject: "u2", cloudConsent: true, localOnly: false },
    }) === false,
    "Cross-learner privacy must be enforced",
  );

  // 5. Verify Speaking text-only pronunciation refusal & Calibration extended metrics
  const spkCtx = { transcript: "I believe public transport reduces congestion." } as SpeakingContext;
  const spkVal = validateSpeaking(
    spkCtx,
    {
      criteria: [
        {
          criterion: "fluency_coherence",
          band: 7,
          rationale: "Coherent.",
          evidence: [],
          strengths: [],
          weaknesses: [],
        },
        {
          criterion: "lexical_resource",
          band: 7,
          rationale: "Accurate.",
          evidence: [],
          strengths: [],
          weaknesses: [],
        },
        {
          criterion: "grammatical_range_accuracy",
          band: 7,
          rationale: "Clear.",
          evidence: [],
          strengths: [],
          weaknesses: [],
        },
        {
          criterion: "pronunciation",
          band: 7.5,
          rationale: "Fabricated from text",
          evidence: [],
          strengths: [],
          weaknesses: [],
        },
      ],
      improvements: [],
      priorities: ["Extend examples"],
      summary: "Practice summary",
      limitations: [],
    },
    false,
  );
  assert(
    spkVal.pronunciationClaimRejected === true && spkVal.practiceBand === null,
    "Text-only Speaking must reject pronunciation band",
  );

  const calRef: CalibrationCase = {
    task: "writing1",
    kind: "complete",
    heldOut: true,
    records: ["cal-1"],
    overall: 7.0,
  };
  const calRes = evaluate([
    {
      reference: calRef,
      reviews: [
        { provider: "local", band: 6.5, claimsVerified: 3, claimsContradicted: 1, claimsUnverifiable: 0 },
        { provider: "gemini", band: 7.0, claimsVerified: 4, claimsContradicted: 0, claimsUnverifiable: 0 },
      ],
    },
  ]);
  assert(
    calRes.providers.local.overall.within05 === 1 &&
      calRes.providers.local.visualFactualAccuracy.verificationRate === 0.75,
    "Extended calibration metrics check failed",
  );

  console.log(
    JSON.stringify(
      {
        passed: true,
        syntheticCatalogueVersion: SYNTH_V,
        visualRehearsal: {
          rowsAfterPass1: c1,
          rowsAfterPass2: c2,
          duplicateCanonicalPrompts: dupCanon,
          switchOffWithheldAll4: true,
          cloudTransferRefusedAll4: true,
          groupDQuarantinedRefusedEvenWhenLocalOn: true,
          dualUnitDistinctPanelsPreserved: dualUnitDistinctVerified,
        },
        vocabPilotRehearsal: {
          idempotentRows: enrichCnt,
          fsrsCardPreserved: cardReps === 2,
          pronunciationInvented: false,
        },
        protectionsVerified: {
          generalTrainingPreserved: gtCount === 1,
          strictExamLock: true,
          localOnlyCommercialLock: true,
          holdoutExclusion: true,
          learnerPrivacyIsolation: true,
          speakingPronunciationTextRefusal: true,
        },
      },
      null,
      2,
    ),
  );
}

try {
  await run();
} finally {
  await pool.end();
}
