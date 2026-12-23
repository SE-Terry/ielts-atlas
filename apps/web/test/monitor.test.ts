import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript operator tool
import { changes, judge } from "../../../deploy/monitor.mjs";

// biome-ignore lint/suspicious/noExplicitAny: the tool is plain JavaScript
type Look = any;
const good = (): Look => ({
  units: { "atlas-api": { state: "active", restarts: 0, since: "1" }, "atlas-stt": { state: "active", restarts: 0, since: "1" } },
  local: { web: true, api: true }, public: { front: true, funnel: true },
  database: { failed24h: 0, open: 0, oldestOpenMinutes: 0, stuckRuns: 0, stuckAnswers: 0, heldCalls: 0, usdDay: 0, usdMonth: 1 }, budget: { day: 2, month: 20 },
  disks: { system: { free: 0.33, freeGb: 36 } }, memory: { availableGb: 15, swapUsedGb: 7.9, oomKills: 0 }, backup: { setHours: 10, copyHours: 12 }, lockouts: 0, frigate: { inferenceMs: 66514783 },
});
const having = (change: (l: Look) => void) => { const l = good(); change(l); return l; };
const keys = (now: Look, before: Look = good()) => judge(now, before).map((f: { key: string }) => f.key);
const text = (now: Look, before: Look) => judge(now, before).map((f: { text: string }) => f.text).join("; ");

describe("monitor", () => {
  it("is silent when all is well, with full swap and a wrong Frigate time as well", () => expect(judge(good(), null)).toEqual([]));
  it("tells a fault of the site from one of Funnel and one of Vercel, on the second look", () => {
    const vercel = having((l) => { l.public.front = false; }), funnel = having((l) => { l.public = { front: false, funnel: false }; });
    const site = having((l) => { l.public = { front: false, funnel: false }; l.local.web = false; });
    expect(keys(vercel)).toEqual([]);
    expect(text(vercel, vercel)).toContain("Vercel or the way there");
    expect(text(funnel, funnel)).toContain("Tailscale Funnel or the internet");
    expect(text(site, site)).toContain("because the site itself is");
    expect(keys(having((l) => { l.public = { front: null, funnel: null }; }))).toEqual([]); // not configured
  });
  it("notices a service that is down and one that came back by itself, but not a planned restart", () => {
    expect(judge(having((l) => { l.units["atlas-api"].state = "failed"; }), good())).toMatchObject([{ key: "unit:atlas-api", level: "alarm" }]);
    expect(judge(having((l) => { l.units["atlas-stt"].state = "inactive"; }), good())).toMatchObject([{ level: "warning" }]);
    expect(keys(having((l) => { l.units["atlas-api"] = { state: "active", restarts: 1, since: "2" }; }))).toEqual(["restart:atlas-api"]);
    expect(keys(having((l) => { l.units["atlas-api"].since = "2"; }))).toEqual([]);
  });
  it("notices work that does not move, money and room", () => {
    const f = (change: (d: Look) => void) => keys(having((l) => change(l.database)));
    expect(f((d) => { d.failed24h = 1; })).toEqual(["failed"]);
    expect(f((d) => { d.stuckRuns = 1; })).toEqual(["stuck-runs"]);
    expect(f((d) => { d.stuckAnswers = 1; })).toEqual(["stuck-answers"]);
    expect(f((d) => { d.open = 7; d.oldestOpenMinutes = 130; })).toEqual(["queue-age", "queue"]);
    expect(f((d) => { d.usdDay = 1.7; d.usdMonth = 20; d.heldCalls = 1; })).toEqual(["cost-day", "cost-month", "cost-held"]);
    expect(keys(having((l) => { l.database = null; }))).toEqual([]);
    expect(keys(having((l) => { l.database = null; }), having((l) => { l.database = null; }))).toEqual(["database"]);
    expect(judge(having((l) => { l.disks.system = { free: 0.04, freeGb: 4 }; }), good())).toMatchObject([{ key: "disk:system", level: "alarm" }]);
    expect(keys(having((l) => { l.memory = { availableGb: 1, swapUsedGb: 8, oomKills: 1 }; }))).toEqual(["memory", "oom"]);
    expect(keys(having((l) => { l.backup = { setHours: 31, copyHours: null }; l.lockouts = 2; }))).toEqual(["backup", "copy", "lockouts"]);
  });
  it("reports a fault when it begins, grows and ends, not in between", () => {
    const w = [{ key: "disk:system", level: "warning", text: "14 GB" }], a = [{ key: "disk:system", level: "alarm", text: "4 GB" }];
    expect(changes(w, [])).toMatchObject([{ began: true }]);
    expect(changes(w, w)).toEqual([]);
    expect(changes(a, w)).toMatchObject([{ began: true, level: "alarm" }]);
    expect(changes([], a)).toMatchObject([{ began: false }]);
  });
});
