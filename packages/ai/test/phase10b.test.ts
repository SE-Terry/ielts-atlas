import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { syntheticVisualV1, visualV1, disclosureV1 } from "../../contracts/ai";
import { selectEvidence, disclosure, pictureMayLeave } from "../assessment/evidence";
import { decide, tutorEvents } from "../routing";
import { evaluate, exclusions, type CalibrationCase } from "../calibration";
import { aiConfigSchema } from "../config";
import { MockAIProvider } from "../providers/mock";
import { reviewMessages, type WritingContext } from "../assessment/writing";
import { taskOf } from "../tutor";

const local = new MockAIProvider("local", []).capabilities();
const cloud = { ...local, external: true, image: true, audio: true };
const authority = { owner: "a", subject: "a", cloudConsent: true, localOnly: false };
const image = {
  data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="42" height="10"/></svg>'),
  mime: "image/svg+xml",
};
const digest = createHash("sha256").update(image.data).digest("hex");
const source = {
  promptId: "demo",
  origin: "atlas-academic",
  version: "demo-v1",
  asset: "demo",
  page: null,
  digest,
  policy: true,
  approved: true,
  metadata: { ...syntheticVisualV1, sha256: digest },
};

it("requires consent, reviewed bytes, source policy and the owner's switch before a picture goes to the cloud", () => {
  expect(aiConfigSchema.parse({}).AI_ATLAS_VISUAL_CLOUD_ENABLED).toBe(false);
  expect(selectEvidence(source, image, cloud, true, true).original).toBe(image);
  for (const e of [
    selectEvidence(source, image, cloud, false, true),
    selectEvidence(source, image, cloud, true, false),
    ...[
      { policy: false },
      { digest: null },
      ...["private", "teacher", "calibration", "commercial-textbook-intel", "unknown"].map((origin) => ({
        origin,
      })),
    ].map((x) => selectEvidence({ ...source, ...x }, image, cloud, true, true)),
  ]) {
    expect(e.original).toBeNull();
    expect(e.structured).toBeNull();
  }
});
it("sends Atlas's description of a picture to the cloud only after an owner approved it, also when the picture goes", () => {
  const e = selectEvidence({ ...source, approved: false }, image, cloud, true, true);
  expect([e.original, e.structured]).toEqual([image, null]);
  expect(e.audit).toMatchObject({ image: true, structured: false, cloudEligible: true, withheld: false });
  expect(selectEvidence(source, image, cloud, true, true).structured).toEqual(syntheticVisualV1.data);
});
it("lets the picture of a question leave this server by its source, the policy table and the owner's switch", () => {
  const of = (origin: string) => ([[true, true], [true, false], [null, true], [null, false], [false, true]] as const).map(([policy, on]) => pictureMayLeave(origin, policy, on));
  for (const origin of ["ielts", "idp"]) expect([origin, of(origin)]).toEqual([origin, [true, true, false, false, false]]);
  for (const origin of ["atlas-academic", "atlas-practice"]) expect([origin, of(origin)]).toEqual([origin, [true, false, true, false, false]]);
  for (const origin of ["legacy-msg", "cambridge", "commercial-textbook-intel", "unknown", ""]) expect([origin, of(origin)]).toEqual([origin, [false, false, false, false, false]]);
});
it("gives a private picture to a reviewer on this server that reads pictures, and to nobody else", () => {
  const secret = { ...source, origin: "legacy-msg", policy: false, digest: null, metadata: null };
  const sees = { ...local, image: true };
  expect(selectEvidence(secret, image, sees, false, false, true)).toMatchObject({ original: image, structured: null, audit: { image: true, cloudEligible: false, localOnly: true, withheld: false } });
  // Every permission there is, for a source somebody opened by mistake: still not to the cloud.
  for (const policy of [false, null, true]) {
    const e = selectEvidence({ ...secret, policy, approved: true, digest, metadata: source.metadata }, image, cloud, true, true, true);
    expect([policy, e.original, e.structured, e.audit.cloudEligible, e.audit.withheld]).toEqual([policy, null, null, false, true]);
  }
  // Not without the owner's switch, and a model that reads no pictures is not said to have one.
  expect(selectEvidence(secret, image, sees, true, true, false).original).toBeNull();
  const text = selectEvidence(secret, image, local, true, true, true);
  expect([text.original, text.audit.image, text.audit.withheld]).toEqual([null, false, false]);
  const run = { role: "review:local", provider: "local", status: "completed", usage: { evidence: text.audit } };
  expect(disclosure("writing", "Academic Writing Task 1", "completed", [run]).reviewers[0]).toMatchObject({ received: ["text"], visual: "unavailable", canVerifyVisual: false });
});
it("sends exact reviewed data to a text reviewer and preserves a limitation on mismatch", () => {
  const e = selectEvidence(source, image, local, false, false, true);
  expect(e.original).toBeNull();
  expect(e.structured).toEqual(syntheticVisualV1.data);
  for (const mismatch of [
    { version: "v2" },
    { promptId: "another" },
    { digest: "changed" },
    { metadata: {} },
  ])
    expect(selectEvidence({ ...source, ...mismatch }, image, local, false, false, true).structured).toBeNull();
  const ctx = {
    task: { module: "Academic", task: 1 },
    references: { local: [] },
    rubric: { text: "test" },
    structured: e.structured,
  } as unknown as WritingContext;
  expect(JSON.stringify(reviewMessages(ctx, "local"))).toContain("Rail");
  expect(JSON.stringify(reviewMessages(ctx, "local"))).toContain("unverifiable");
});
it("keeps a description of an Atlas picture from the reviewer on this server until the owner's switch is on", () => {
  for (const caps of [local, { ...local, image: true }]) {
    const off = selectEvidence(source, image, caps, true, true, false);
    expect([off.structured, off.original]).toEqual([null, null]);
    expect(off.audit).toMatchObject({ structured: false, image: false, withheld: true });
    // Nobody who forgets to pass the switch opens it.
    expect(selectEvidence(source, image, caps, true, true).structured).toBeNull();
  }
  expect(selectEvidence(source, image, local, true, true, true).structured).toEqual(syntheticVisualV1.data);
  // The cloud has its own switch: this one neither opens nor closes it.
  expect(selectEvidence(source, image, cloud, true, false, true).structured).toBeNull();
  expect(selectEvidence(source, image, cloud, true, true, false).structured).toEqual(syntheticVisualV1.data);
  // The learner's report says that the visual was held back, not that it was seen.
  const run = { role: "review:local", provider: "local", status: "completed", usage: { evidence: selectEvidence(source, image, local, true, false).audit } };
  expect(disclosure("writing", "Academic Writing Task 1", "completed", [run]).reviewers[0]).toMatchObject({ received: ["text"], visual: "withheld", canVerifyVisual: false });
});
it("validates seven visual forms without accepting invented or missing values", () => {
  for (const kind of ["line", "bar", "pie", "table", "mixed", "process", "map"]) {
    const data =
      kind === "map"
        ? { kind, relationships: [["town", "north of", "river"]], periods: [] }
        : kind === "process"
          ? { kind, stages: ["collect", "cool"], direction: "clockwise" }
          : { ...syntheticVisualV1.data, kind };
    expect(visualV1.safeParse({ ...syntheticVisualV1, data }).success).toBe(true);
  }
  expect(visualV1.safeParse({ ...syntheticVisualV1, data: { kind: "table" } }).success).toBe(false);
});
it("reports independent evidence, original availability, disputes and audio limitations", () => {
  const runs = [local, cloud].map((caps, i) => ({
    role: `review:${i}`,
    provider: String(i),
    status: "completed",
    usage: { evidence: selectEvidence(source, image, caps, true, false, true).audit },
    output: { criteria: [{ criterion: "task", band: 6 + i }] },
  }));
  const d = disclosureV1.parse(disclosure("writing", "Academic Writing Task 1", "partially_completed", runs));
  expect(d).toMatchObject({
    partial: true,
    disagreement: true,
    unofficial: true,
    reviewers: [
      { received: ["text", "structured"], canVerifyVisual: true },
      { visual: "withheld", originalAvailable: true, canVerifyVisual: false },
    ],
  });
  expect(disclosure("speaking", "", "completed", []).pronunciationLimited).toBe(true);
});
it("keeps dual formal reviews and one eligible interactive provider", () => {
  const options = { local, gemini: cloud };
  expect(decide("writing", authority, options).providers).toHaveLength(2);
  expect(decide("speaking", authority, options).providers).toEqual(["local"]);
  expect(decide("education", authority, { ...options, deterministic: true }).providers).toEqual([]);
  expect(decide("tutor", authority, options).providers).toEqual(["gemini"]);
  expect(decide("textbook", authority, { ...options, needsImage: true }).providers).toEqual([]);
  expect(decide("tutor", { ...authority, localOnly: true }, { gemini: cloud }).reason).toBe("unavailable");
  expect(() => decide("tutor", { ...authority, subject: "b" }, options)).toThrow();
});
it("emits ordered validated tutor events and honours cancellation", async () => {
  const c = new AbortController();
  const events = await collect(tutorEvents("x", c.signal, async () => "a".repeat(180)));
  expect(events.map((e) => e.type)).toEqual(["queued", "generating", "delta", "delta", "complete"]);
  expect(events.map((e) => e.seq)).toEqual([0, 1, 2, 3, 4]);
  const stopped = await collect(
    tutorEvents("x", c.signal, async (signal) => {
      c.abort();
      signal.throwIfAborted();
      return "secret";
    }),
  );
  expect(stopped.map((e) => e.type)).toEqual(["queued", "generating", "cancelled"]);
});
it("separates held-out complete work from commentary and partial evidence", () => {
  const reference: CalibrationCase = {
    kind: "complete",
    heldOut: true,
    task: "writing1",
    records: ["one", "copy"],
    overall: 7,
    criteria: { task: 6 },
  };
  expect(() => exclusions([{ ...reference, records: [] }])).toThrow();
  const reviews = [
    {
      provider: "a",
      band: 5,
      criteria: { task: 5 },
      unsupportedQuotes: 1,
      checked: 2,
      grounded: 1,
      ms: 20,
      usd: 0,
    },
    { provider: "b", band: 7 },
  ];
  const result = evaluate([
    { reference, reviews },
    { reference: { ...reference, kind: "partial" }, reviews },
    { reference: { ...reference, kind: "commentary" }, reviews },
  ]);
  expect(result.agreement.severe).toBe(1);
  expect(result.providers.a).toMatchObject({
    overall: { n: 1, bias: -2 },
    criteria: { task: { mae: 1 } },
    grounding: 0.5,
  });
});

async function collect<T>(stream: AsyncIterable<T>) {
  const out: T[] = [];
  for await (const item of stream) out.push(item);
  return out;
}

it("reads the number of a writing task as the task, not as a band", () => {
  expect(taskOf("What makes a clear overview in Writing Task 1?", "writing")).toEqual({ query: "What makes a clear overview in Writing Task?", task: "task1" });
  expect(taskOf("What does Band 7 ask for in task2?", "writing")).toEqual({ query: "What does Band 7 ask for in task?", task: "task2" });
  expect(taskOf("Is Task 2 worth more than Task 1?", "writing").task).toBeUndefined(); // both are meant
  expect(taskOf("Listening task 2", undefined).task).toBeUndefined();
  expect(taskOf("Explain Band 1", "writing").query).toBe("Explain Band 1");
});
