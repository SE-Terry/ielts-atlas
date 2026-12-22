import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript release tool
import { carryOver } from "../../../deploy/release-static.mjs";

describe("static files of recent releases", () => {
  let root = "";
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "atlas-static-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  const release = (name: string, age: number, files: Record<string, string>) => {
    for (const app of ["web", "admin"]) {
      const next = join(root, name, "apps", app, ".next");
      mkdirSync(join(next, "static", "chunks"), { recursive: true });
      for (const [f, body] of Object.entries(files)) writeFileSync(join(next, "static", "chunks", f), body);
      writeFileSync(join(next, "BUILD_ID"), name);
      const at = Date.now() / 1000 - age;
      utimesSync(join(next, "BUILD_ID"), at, at);
    }
    return join(root, name);
  };
  const has = (name: string, f: string) => existsSync(join(root, name, "apps/web/.next/static/chunks", f));

  it("carries over only what the last releases built themselves", () => {
    release("r1", 400, { "a.js": "1", "shared.js": "s" });
    carryOver(release("r2", 300, { "b.js": "2", "shared.js": "s" }), 2);
    expect(has("r2", "a.js")).toBe(true);
    carryOver(release("r3", 200, { "c.js": "3" }), 2);
    const r4 = release("r4", 100, { "d.js": "4" });
    expect(carryOver(r4, 2).web).toEqual({ own: 1, copied: 3, from: 2 });
    expect([has("r4", "b.js"), has("r4", "c.js"), has("r4", "shared.js")]).toEqual([true, true, true]);
    // r1's file reached r2 and r3 as a carried file; it does not travel further.
    expect(has("r4", "a.js")).toBe(false);
    // Running again changes nothing and still knows its own files.
    expect(carryOver(r4, 2).web).toEqual({ own: 1, copied: 0, from: 2 });
  });

  it("refuses to replace a file that has the same name and other content", () => {
    release("r1", 200, { "a.js": "old" });
    const r2 = release("r2", 100, { "a.js": "new" });
    expect(() => carryOver(r2)).toThrow(/differs/);
    expect(readFileSync(join(r2, "apps/web/.next/static/chunks/a.js"), "utf8")).toBe("new");
  });
});
