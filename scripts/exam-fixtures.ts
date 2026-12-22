/**
 * Synthetic examination material for tests and the local preview: invented passages, questions,
 * a generated tone instead of speech, and drawn charts. It is not educational content, carries the
 * source id `synthetic-fixture`, is approved with basis `synthetic`, and is refused outside a test
 * database. Production ignores synthetic approvals even if such rows existed.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool as PgPool } from "pg";

const sha = (x: string | Buffer) => createHash("sha256").update(x).digest("hex");
export const fixtureId = (name: string) => sha(`synthetic-exam:${name}`);
const SOURCE = "synthetic-fixture";

/** Minimal text-and-bars PDF, so the page renderer has something real to render. */
export function pdf(pages: { lines: string[]; bars?: number[] }[]): Buffer {
  const objects: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (const [i, p] of pages.entries()) {
    const text = `BT /F1 13 Tf 50 790 Td 18 TL ${p.lines.map((l) => `(${l.replace(/[\\()]/g, "\\$&")}) Tj T*`).join(" ")} ET`;
    const bars = (p.bars ?? []).map((h, n) => `0.${3 + (n % 5)} 0.45 0.4 rg ${80 + n * 75} 120 45 ${h * 4} re f`).join(" ");
    const stream = `${text} ${bars}`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
function tone(seconds: number, hz: number): Buffer {
  const dir = mkdtempSync(join(tmpdir(), "atlas-tone-"));
  const file = join(dir, "t.mp3");
  const r = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${hz}:sample_rate=16000:duration=${seconds}`, "-af", "volume=0.05", "-ac", "1", "-b:a", "16k", "-y", file]);
  if (r.status !== 0) throw new Error("ffmpeg could not create the fixture tone");
  const data = readFileSync(file);
  rmSync(dir, { recursive: true });
  return data;
}

type Block = { kind: string; first: number; last: number };
/** Every normalized question type appears across the two papers. */
const PAPERS: Record<string, Block[][]> = {
  "reading-a": [
    [{ kind: "TFNG", first: 1, last: 6 }, { kind: "sentence completion", first: 7, last: 13 }],
    [{ kind: "headings", first: 14, last: 19 }, { kind: "matching features", first: 20, last: 26 }],
    [{ kind: "multiple choice", first: 27, last: 31 }, { kind: "YNNG", first: 32, last: 36 }, { kind: "summary", first: 37, last: 40 }],
  ],
  "reading-b": [
    [{ kind: "table", first: 1, last: 7 }, { kind: "TFNG", first: 8, last: 13 }],
    [{ kind: "matching information", first: 14, last: 20 }, { kind: "short answer", first: 21, last: 27 }],
    [{ kind: "matching sentence endings", first: 28, last: 33 }, { kind: "diagram", first: 34, last: 40 }],
  ],
};
const LISTENING: Block[] = [
  { kind: "form completion", first: 1, last: 10 }, { kind: "multiple choice", first: 11, last: 15 }, { kind: "plan/map/diagram labelling", first: 16, last: 20 },
  { kind: "matching", first: 21, last: 30 }, { kind: "note completion", first: 31, last: 40 },
];
/** The invented key. Tests answer from this function, never from the API. */
export function fixtureAnswer(kind: string, n: number): string {
  if (kind === "TFNG") return ["TRUE", "FALSE", "NOT GIVEN"][n % 3];
  if (kind === "YNNG") return ["YES", "NO", "NOT GIVEN"][n % 3];
  if (kind === "headings") return ["i", "ii", "iii", "iv", "v", "vi", "vii"][n % 7];
  if (/matching|multiple/.test(kind)) return "ABCD"[n % 4];
  return `word${n}`;
}
const instructions = (b: Block) =>
  [
    `Questions ${b.first}-${b.last}`,
    b.kind === "TFNG" ? "Write TRUE, FALSE or NOT GIVEN." : b.kind === "YNNG" ? "Write YES, NO or NOT GIVEN." : b.kind === "headings" ? "Choose the correct heading, i-vii." : /matching|multiple/.test(b.kind) ? "Choose the correct letter, A, B, C or D." : "Write NO MORE THAN TWO WORDS for each answer.",
    ...Array.from({ length: b.last - b.first + 1 }, (_, i) => `${b.first + i}. Invented statement number ${b.first + i} for this test question.`),
  ].join("\n");
const passage = (name: string, n: number) =>
  Array.from({ length: 7 }, (_, i) => `${String.fromCharCode(65 + i)}  ${name}, passage ${n}, paragraph ${i + 1}. This paragraph was invented for software testing. It describes an imaginary harbour town whose clock runs a little slow, and the residents who agreed to keep it that way because visitors enjoyed arriving early.`).join("\n\n");

export type Fixtures = { v: string; readingA: string; readingB: string; listening: string[]; parts: string[]; task1: string[]; task2: string[]; letter: string; gtPaper: string; scenarios: string[][] };

/** Insert the fixtures into the published version of a test database. Idempotent. */
export async function seedExamFixtures(pool: PgPool, assetRoot: string): Promise<Fixtures> {
  const { rows: [db] } = await pool.query("select current_database() name");
  if (!/^atlas_(p8|e2e|test)_/.test(db.name)) throw new Error("Exam fixtures belong in a test database only");
  if (/\/ielts-atlas\/data\//.test(assetRoot)) throw new Error("Exam fixtures need their own asset folder");
  const { rows: [{ v }] } = await pool.query("select v from publication");
  const put = async (table: string, row: Record<string, unknown>) => {
    const k = Object.keys(row);
    await pool.query(`insert into ${table}(${k.join(",")}) values(${k.map((_, i) => `$${i + 1}`).join(",")}) on conflict do nothing`, Object.values(row));
  };
  const identity = (id: string, kind: string) => put("identities", { id, kind });
  await put("sources", { v, id: SOURCE, publisher: "Synthetic test data", permission: "Synthetic test data, not for learners", link: null });
  const asset = async (name: string, data: Buffer, ext: string, mime: string, extra: { duration?: number; pages?: number[] }) => {
    const id = sha(data);
    mkdirSync(join(assetRoot, id.slice(0, 2)), { recursive: true });
    writeFileSync(join(assetRoot, id.slice(0, 2), `${id}.${ext}`), data);
    await put("assets", { v, id, path: `${id.slice(0, 2)}/${id}.${ext}`, size: data.length, mime, duration: extra.duration ?? null, delivery: extra.pages ? "pages" : "file", pages: extra.pages ?? null });
    await put("documents", { v, id: `synthetic-${id.slice(0, 20)}`, source: SOURCE, category: "test", asset: id, origin: null, filename: name });
    return id;
  };
  const section = async (name: string, o: { area: string; blocks: Block[]; asset: string; page: number; test: string | null; audio?: string }) => {
    const id = fixtureId(name);
    await identity(id, "section");
    await put("sections", {
      v, id, source: SOURCE, asset: o.asset, page: o.page, end_page: o.page, test_id: o.test, area: o.area,
      passage: o.audio ? null : passage(name, o.page), transcript: o.audio ? `Synthetic transcript for ${name}. A tone is played instead of speech.` : null,
      audio: o.audio ?? null, key_asset: o.asset, key_text: "Synthetic key",
    });
    for (const b of o.blocks) {
      const group = fixtureId(`${name}:${b.first}`);
      await put("blocks", { v, id: group, section_id: id, instructions_and_items: instructions(b), kind: b.kind, ready: true, first: b.first, last: b.last });
      for (let n = b.first; n <= b.last; n++) await put("items", { v, id: fixtureId(`${name}:item:${n}`), group_id: group, number: n, answer: fixtureAnswer(b.kind, n), explanation: null });
    }
    return id;
  };
  const paper = async (name: string, area: string, label: string) => {
    const file = await asset(`${name}.pdf`, pdf([1, 2, 3].map((n) => ({ lines: [`SYNTHETIC TEST DATA: ${label}`, `Passage ${n}`, "Not educational material"] }))), "pdf", "application/pdf", { pages: [1, 2, 3] });
    const id = fixtureId(name);
    await identity(id, "paper");
    await put("papers", { v, id, source: SOURCE, area, asset: file, name: label, complete: true });
    const blocks = PAPERS[name] ?? PAPERS["reading-a"];
    for (const [i, b] of blocks.entries()) await section(`${name}:p${i + 1}`, { area, blocks: b, asset: file, page: i + 1, test: id });
    return id;
  };
  const readingA = await paper("reading-a", "Academic Reading", "Synthetic Reading paper A");
  const readingB = await paper("reading-b", "Academic Reading", "Synthetic Reading paper B");
  const gtPaper = await paper("reading-gt", "General Training Reading", "Synthetic General Training paper");

  const listening: string[] = [];
  for (const [i, hz] of [220, 262].entries()) {
    const sheet = await asset(`listening-${i}.pdf`, pdf([{ lines: [`SYNTHETIC TEST DATA: Listening ${i + 1}`, "Questions 1-40"] }]), "pdf", "application/pdf", { pages: [1] });
    const audio = await asset(`listening-${i}.mp3`, tone(1230, hz), "mp3", "audio/mpeg", { duration: 1230 });
    listening.push(await section(`listening-${i}`, { area: "Listening", blocks: LISTENING, asset: sheet, page: 1, test: null, audio }));
  }
  const parts: string[] = [];
  const sheet = await asset("parts.pdf", pdf([1, 2, 3, 4].map((n) => ({ lines: [`SYNTHETIC TEST DATA: Part ${n}`] }))), "pdf", "application/pdf", { pages: [1, 2, 3, 4] });
  for (const n of [1, 2, 3, 4]) {
    const audio = await asset(`part-${n}.mp3`, tone(310, 300 + n * 40), "mp3", "audio/mpeg", { duration: 310 });
    const range = { first: n * 10 - 9, last: n * 10 };
    parts.push(await section(`part-${n}`, { area: "Listening", blocks: [{ kind: ["form completion", "multiple choice", "matching", "note completion"][n - 1], ...range }], asset: sheet, page: n, test: null, audio }));
  }

  const prompt = async (name: string, row: Record<string, unknown>, body: string) => {
    const id = fixtureId(name);
    const canonical = fixtureId(`${name}:canonical`);
    await identity(id, "prompt");
    await put("canonical", { v, id: canonical, body });
    await put("prompts", { v, id, canonical_id: canonical, source: SOURCE, ready: true, category: "synthetic", questions: [], themes: [], subtopics: [], types: [], ...row });
    return id;
  };
  const task1: string[] = [];
  for (const [i, visual] of ["bar", "process", "map"].entries()) {
    const chart = await asset(`chart-${i}.pdf`, pdf([{ lines: [`SYNTHETIC TEST DATA: ${visual}`, "Visitors to an imaginary harbour, 2001-2006"], bars: [30, 55, 42, 80, 66, 91].slice(i) }]), "pdf", "application/pdf", { pages: [1] });
    task1.push(await prompt(`task1-${visual}`, { area: "Academic Writing Task 1", skill: "writing", module: "Academic", part: 1, visual, asset: chart, page: 1 }, `The ${visual === "bar" ? "chart" : visual} below shows invented information about visitors to an imaginary harbour. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.`));
  }
  const task2: string[] = [];
  for (const theme of ["Clocks", "Harbours", "Lighthouses"])
    task2.push(await prompt(`task2-${theme}`, { area: "Academic Writing Task 2", skill: "writing", module: "Academic", part: 2, themes: [theme] }, `Some people think imaginary towns should keep their ${theme.toLowerCase()} unchanged. Others disagree. Discuss both views and give your own opinion.`));
  const letter = await prompt("gt-letter", { area: "General Training Writing Task 1", skill: "writing", module: "General Training", part: 1 }, "Write a letter to an imaginary harbour master.");
  const scenarios: string[][] = [];
  for (const topic of ["Imaginary harbours", "Slow clocks"])
    scenarios.push([
      await prompt(`speaking-1-${topic}`, { area: "Speaking Part 1", skill: "speaking", part: 1, topic: "Your town", questions: ["Do you live near water?", `What do people say about ${topic.toLowerCase()}?`, "How do you usually travel to school or work?", "What would you change about your town?"] }, `Synthetic Part 1 for ${topic}`),
      await prompt(`speaking-2-${topic}`, { area: "Speaking Part 2", skill: "speaking", part: 2, topic, cue: `Describe a visit connected with ${topic.toLowerCase()}.\nYou should say:\n- when it was\n- who you were with\n- what you saw\nand explain why you remember it.` }, `Synthetic Part 2 for ${topic}`),
      await prompt(`speaking-3-${topic}`, { area: "Speaking Part 3", skill: "speaking", part: 3, topic, questions: ["Why do people like old places?", "Should a town change to suit visitors?", "How might small towns look in fifty years?"] }, `Synthetic Part 3 for ${topic}`),
    ]);
  return { v, readingA, readingB, listening, parts, task1, task2, letter, gtPaper, scenarios };
}

/** Synthetic approvals, using the digests the engine itself computes. */
export async function approveFixtures(pool: PgPool, f: Fixtures, what: { papers?: boolean; sections?: boolean; parts?: boolean } = {}) {
  const { hashOf } = await import("../apps/api/src/exams/resource");
  const { loadPool } = await import("../apps/api/src/exams/pool");
  const p = await loadPool(f.v, undefined, true);
  const add = (kind: string, entity: string, digest: string, module: string, extra: { members?: string[]; topic?: string } = {}) =>
    pool.query(`insert into exam_certifications(kind,entity,digest,module,v,members,topic,origin,basis,evidence) values($1,$2,$3,$4,$5,$6,$7,'editorial','synthetic','{"note":"synthetic fixture"}') on conflict do nothing`, [kind, entity, digest, module, f.v, extra.members ?? [], extra.topic ?? null]);
  if (what.papers !== false)
    for (const x of p.papers.filter((y) => [f.readingA, f.readingB, ...f.listening].includes(y.id))) await add(x.skill === "reading" ? "reading_paper" : "listening_paper", x.id, x.digest, x.skill === "reading" ? "Academic" : "Shared");
  if (what.sections) for (const s of p.sections.filter((y) => [f.readingA, f.readingB].includes(y.test ?? ""))) await add("reading_section", s.id, s.digest, "Academic");
  if (what.parts) for (const s of p.sections.filter((y) => f.parts.includes(y.id))) await add("listening_part", s.id, s.digest, "Shared");
  for (const t of p.tasks.filter((y) => [...f.task1, ...f.task2].includes(y.id))) await add("writing_task", t.id, t.digest, "Academic");
  for (const [i, members] of f.scenarios.entries())
    await add("speaking_scenario", fixtureId(`scenario-${i}`), hashOf(members.map((id) => p.speaking.find((s) => s.id === id)?.digest ?? "")), "Shared", { members, topic: ["Imaginary harbours", "Slow clocks"][i] });
}
