import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { db, env, sql } from "../database";
import { hash, checkedAsset } from "../database/assets";
const str = z.string(),
  id = str.min(1),
  arr = z.array(str),
  num = z.number().int(),
  flag = z.boolean();
const row = z.object({ id }),
  v1 = row.extend({ schema_version: z.literal(1) });
const validation = z.object({
  passed: z.literal(true),
  private_assets_excluded: z.literal(true),
  table_counts: z.record(id, num),
});
export function stage(root = env.DATASET_ROOT) {
  const files: Record<string, string> = {};
  function read(file: string) {
    const content = readFileSync(join(root, file), "utf8");
    files[file] = hash(content);
    return content;
  }
  const report = validation.parse(JSON.parse(read("../reports/phase2-validation-report.json")));
  const registry = z
    .record(
      id,
      z.object({
        name: id,
        publisher: str.optional(),
        permission: str.optional(),
        status: id,
        origin: str.optional(),
        location: str.optional(),
      }),
    )
    .parse(JSON.parse(read("../reports/source-inventory.json")));
  const sources = Object.entries(registry)
    .filter(([, s]) => s.status === "complete")
    .map(([id, s]) => ({
      id,
      publisher: s.publisher ?? s.name,
      permission: s.permission,
      link: (s.origin ?? s.location)?.startsWith("https://") ? (s.origin ?? s.location) : null,
    }));
  function load<T extends z.ZodType>(name: string, schema: T) {
    const path = name.includes("/")
      ? name
      : ["matches", "lexemes", "senses"].includes(name)
        ? `enrichment/vocabulary/${name}`
        : `processed/atlas/${name}`;
    const list = read(`${path}.jsonl`)
      .trimEnd()
      .split("\n")
      .map((line) => schema.parse(JSON.parse(line)));
    if (!name.includes("/") && report.table_counts[name] !== list.length)
      throw Error(`Invalid count for ${name}`);
    return list;
  }
  const documents = load(
    "documents",
    row.extend({
      asset: id,
      source: id,
      category: id,
      pages: arr,
      filename: id,
      origin: id,
      acquired_at: id,
    }),
  ).map((d) => ({
    ...d,
    origin: d.source === "legacy-msg" ? null : d.origin,
    filename: d.source === "legacy-msg" ? null : d.filename,
  }));
  const sourceRows = ["writing/academic/task2", "writing/general-training", "speaking"].flatMap((p) =>
    load(
      `blacktim/${p}/questions`,
      v1.extend({
        themes: arr.optional(),
        subtopics: arr.optional(),
        question_types: arr.optional(),
        topic: str.nullish(),
        cue_card: str.nullish(),
        questions: arr.optional(),
        report_date: str.nullish(),
      }),
    ),
  );
  const details = new Map(sourceRows.map((r) => [r.id, r]));
  const canonical = load("canonical_questions", row.extend({ text: str })).map((x) => ({
    id: x.id,
    body: x.text,
  }));
  const prompts = load(
    "prompts",
    v1.extend({
      source: id,
      original_id: str.nullable(),
      origin: id,
      area: id,
      text: str,
      category: id,
      ready: flag,
      visual: str.nullable(),
      asset: id.nullable(),
      audio: id.nullable(),
      page: num.nullable(),
      canonical_id: id,
      date_label: str.nullable(),
    }),
  ).map((p) => {
    const x = details.get(p.id);
    if (p.category === "blacktim_source" && !x) throw Error("Missing BlackTim row");
    const parts = /^(?:(Academic|General Training) Writing Task|Speaking Part) ([123])$/.exec(p.area);
    if (!parts) throw Error("Unsupported skill");
    return {
      ...p,
      origin: p.source === "legacy-msg" ? null : p.origin,
      module: parts[1] ?? null,
      skill: parts[1] ? "writing" : "speaking",
      part: Number(parts[2]),
      ready: p.ready && !!p.text.trim() && (p.area !== "Academic Writing Task 1" || !!p.asset),
      themes: x?.themes ?? [],
      subtopics: x?.subtopics ?? [],
      types: x?.question_types ?? [],
      topic: x?.topic,
      cue: x?.cue_card,
      questions: x?.questions ?? [],
      reported: x?.report_date ?? p.date_label,
    };
  });
  const scripts = load(
    "scripts",
    v1.extend({
      source: id,
      asset: id,
      page: num,
      end_page: num,
      question_id: id.nullable(),
      author_type: id,
      answer: str.nullable(),
      words: num.nullable(),
      score: z.number().nullable(),
      criteria_scores: z.json(),
      comments: str.nullable(),
    }),
  );
  const assessment = load(
    "assessment",
    row.extend({ asset: id, topic: id, version: str.nullable(), pdf_created: str.nullable() }),
  ).map((a) => ({ ...a, body: documents.find((d) => d.asset === a.asset)?.pages.join("\n") }));
  const phrases = load(
    "phrases",
    row.extend({ asset: id, topic: str.nullable(), issue: str.nullable(), phrase: str, meaning: str }),
  );
  const papers = load("tests", row.extend({ source: id, asset: id, area: id, name: id, complete: flag }));
  const sections = load(
    "sections",
    v1.extend({
      source: id,
      asset: id,
      page: num,
      end_page: num,
      test_id: id.nullable(),
      area: id,
      passage: str.nullable(),
      audio: id.nullable(),
      transcript: str.nullable(),
      key_asset: id,
      key_text: id,
    }),
  );
  const blocks = load(
    "groups",
    row.extend({ section_id: id, instructions_and_items: id, kind: id, first: num, last: num, ready: flag }),
  );
  const items = load(
    "items",
    row.extend({ group_id: id, number: num, answer: id, explanation: str.nullable() }),
  );
  const assets = load(
    "assets",
    row.extend({ path: id, size: num, mime: id, duration: z.number().nullable() }),
  ).map((a) => {
    const path = a.path.replace(/^data\/attachments\//, "");
    if (checkedAsset(a.id, path).data.length !== a.size) throw Error("Asset size mismatch");
    const doc = documents.find((d) => d.asset === a.id);
    if (!doc) throw Error("Asset without provenance");
    const pages = new Set<number>();
    for (const s of sections.filter((s) => s.asset === a.id)) {
      for (let i = s.page; i <= s.end_page; i++) {
        if (
          !s.test_id &&
          (i === s.end_page || /recording and transcript|\(recording|\(answers\)/i.test(doc.pages[i - 1]))
        )
          break;
        pages.add(i);
      }
    }
    for (const p of prompts) if (p.asset === a.id && p.page) pages.add(p.page);
    for (const s of scripts) if (s.asset === a.id) for (let i = s.page; i <= s.end_page; i++) pages.add(i);
    const delivery =
      (doc.category === "visual" && ["image/png", "image/jpeg"].includes(a.mime)) ||
      (doc.category === "audio" && a.mime === "audio/mpeg") ||
      (a.mime === "application/pdf" &&
        ["assessment", "supplementary", "grammar and writing"].includes(doc.category))
        ? "file"
        : a.mime === "application/pdf" && pages.size
          ? "pages"
          : "blocked";
    return { ...a, path, delivery, pages: delivery === "pages" ? [...pages] : [] };
  });
  const filesById = new Map(assets.map((a) => [a.id, a]));
  for (const p of prompts) {
    if (p.ready && p.area === "Academic Writing Task 1") {
      const file = filesById.get(p.asset ?? "");
      if (
        !file ||
        file.delivery === "blocked" ||
        (file.delivery === "pages" && !file.pages.includes(p.page ?? 0))
      )
        throw Error("Undeliverable writing visual");
    }
  }
  for (const s of sections) {
    const groups = blocks.filter((b) => b.section_id === s.id);
    if (
      !groups.length ||
      (s.area === "Listening" && filesById.get(s.audio ?? "")?.mime !== "audio/mpeg") ||
      (s.area !== "Listening" && !s.passage)
    )
      throw Error("Missing section dependency");
  }
  for (const b of blocks) {
    const positions = items.filter((i) => i.group_id === b.id);
    if (
      b.ready &&
      (positions.length !== b.last - b.first + 1 ||
        positions.some((i) => i.number < b.first || i.number > b.last || !i.answer.trim()))
    )
      throw Error("Incomplete key");
  }
  for (const paper of papers) {
    const parts = sections.filter((s) => s.test_id === paper.id);
    const groups = blocks.filter((b) => parts.some((s) => s.id === b.section_id));
    if (
      paper.complete &&
      (!parts.length ||
        groups.some((g) => !g.ready) ||
        new Set(items.filter((i) => groups.some((g) => g.id === i.group_id)).map((i) => i.number)).size !==
          40)
    )
      throw Error("Incomplete paper");
  }
  const senses = load(
    "senses",
    row.extend({ definitions: arr, examples: arr, members: arr, source: id, asset: id }),
  ).map((s) => ({ ...s, search_text: [...s.members, ...s.definitions].join(" ") }));
  const lexemes = load(
    "lexemes",
    row.extend({ lemma: id, pos: id, senses: arr, ipa: z.array(z.json()), forms: arr }),
  );
  const pronunciations = new Set(lexemes.filter((l) => l.ipa.length).map((l) => l.id));
  const examples = new Set(senses.filter((s) => s.examples.length).map((s) => s.id));
  const matches = load(
    "matches",
    row.extend({
      level: id,
      word: id,
      guideword: str.nullable(),
      part_of_speech: str.nullable(),
      sense_id: id.nullable(),
      status: z.enum([
        "unmatched",
        "exact_match",
        "probable_match",
        "requires_review",
        "multiple_candidates",
      ]),
      candidate_ids: arr,
      lexeme_ids: arr,
    }),
  );
  const entries = new Map(
    ["b1", "b2", "c1", "c2"]
      .flatMap((level) =>
        load(
          `blacktim/vocabulary/${level}/entries`,
          v1.extend({
            dataset: id,
            source_record_id: id,
            source_url: id,
            base_word: str.nullable(),
            topics: arr,
          }),
        ),
      )
      .map((r) => [r.id, r]),
  );
  if (entries.size !== matches.length) throw Error("Vocabulary mismatch");
  const vocabulary = matches.map((m) => {
    const e = entries.get(m.id);
    if (!e || (m.sense_id && !m.candidate_ids.includes(m.sense_id))) throw Error("Invalid match");
    return {
      ...m,
      source: e.dataset,
      original_id: e.source_record_id,
      origin: e.source_url,
      base_word: e.base_word,
      topics: e.topics,
      pronunciation: m.lexeme_ids.some((l) => pronunciations.has(l)),
      has_example: !!m.sense_id && examples.has(m.sense_id),
    };
  });
  const candidates = matches.flatMap((m) => m.candidate_ids.map((sense) => ({ entry: m.id, sense })));
  const forms = matches.flatMap((m) => m.lexeme_ids.map((lexeme) => ({ entry: m.id, lexeme })));
  const identities = [
    ...prompts.map((p) => ({ id: p.id, kind: p.skill })),
    ...sections.map((s) => ({ id: s.id, kind: s.audio ? "listening" : "reading" })),
    ...[{ papers }, { vocabulary }, { assessment }, { phrases }].flatMap((o) =>
      Object.entries(o).flatMap(([kind, list]) => list.map((x: { id: string }) => ({ kind, id: x.id }))),
    ),
  ];
  const tables = {
    sources,
    assets,
    documents: documents.map(({ pages: _, ...doc }) => doc),
    canonical,
    prompts,
    scripts,
    assessment,
    phrases,
    papers,
    sections,
    blocks,
    items,
    senses,
    lexemes,
    vocabulary,
    candidates,
    forms,
  };
  const counts = Object.fromEntries(Object.entries(tables).map(([k, a]) => [k, a.length]));
  const manifest = { schema: 1, files, counts };
  return { v: hash(JSON.stringify(manifest)), manifest, tables, identities };
}
export async function publish(data: ReturnType<typeof stage>, dry = false) {
  const { v, manifest, tables, identities } = data;
  z.object({
    schema: z.literal(1),
    files: z.record(id, str.regex(/^[0-9a-f]{64}$/)),
    counts: z.record(id, num.nonnegative()),
  }).parse(manifest);
  const rollback = Error("dry run");
  let reused = false;
  try {
    await db.transaction(async (tx) => {
      if (!(await tx.execute(sql`select pg_try_advisory_xact_lock(18234) ok`)).rows[0].ok)
        throw Error("Import in progress");
      reused = !!(await tx.execute(sql`select 1 from versions where v=${v}`)).rowCount;
      if (!reused) {
        await tx.execute(sql`insert into versions(v,manifest) values(${v},${JSON.stringify(manifest)})`);
        await tx.execute(
          sql`insert into identities select * from jsonb_populate_recordset(null::identities,${JSON.stringify(identities)}) on conflict(id) do nothing`,
        );
        if (
          (
            await tx.execute(
              sql`select 1 from jsonb_populate_recordset(null::identities,${JSON.stringify(identities)}) i join identities using(id) where i.kind<>identities.kind limit 1`,
            )
          ).rowCount
        )
          throw Error("Identity changed type");
        for (const [name, records] of Object.entries(tables)) {
          const table = sql.identifier(name);
          let inserted = 0;
          for (let offset = 0; offset < records.length; offset += 2000) {
            const batch = JSON.stringify(records.slice(offset, offset + 2000).map((r) => ({ ...r, v })));
            inserted +=
              (
                await tx.execute(
                  sql`insert into ${table} select * from jsonb_populate_recordset(null::${table},${batch})`,
                )
              ).rowCount ?? 0;
          }
          if (inserted !== manifest.counts[name]) throw Error(`Incomplete ${name}`);
        }
      }
      await tx.execute(
        sql`insert into identities select id,'topic' from speaking_topics where v=${v} union all select id,'supplement' from supplements where v=${v} on conflict(id) do nothing`,
      );
      await tx.execute(
        sql`insert into publication values(true,${v}) on conflict(singleton) do update set v=excluded.v`,
      );
      if (dry) throw rollback;
    });
  } catch (e) {
    if (e !== rollback) throw e;
  }
  return { v, manifest, dry, reused };
}
