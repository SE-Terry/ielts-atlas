import { describe, expect, it } from "vitest";
import { z } from "zod";
import { categoryOf } from "../structured";

const schema = z.object({
  summary: z.string().max(10),
  items: z.array(z.string()).min(1).max(2),
  kind: z.enum(["a", "b"]),
  band: z.number().refine((n) => n <= 9, "must be a whole or half band from 0 to 9"),
});
const fail = (v: unknown) => {
  const r = schema.safeParse(v);
  if (r.success) throw new Error("expected failure");
  return r.error;
};
const ok = { summary: "short", items: ["x"], kind: "a", band: 6 };

describe("repair categories (content-free)", () => {
  it("names each kind of structured-output failure", () => {
    expect(categoryOf(new SyntaxError("x"))).toBe("invalid_json");
    expect(categoryOf(new Error("The reply was cut off at the output limit"))).toBe("truncated");
    expect(categoryOf(fail({ ...ok, summary: undefined }))).toBe("missing_field");
    expect(categoryOf(fail({ ...ok, summary: "much too long for ten" }))).toBe("field_too_long");
    expect(categoryOf(fail({ ...ok, items: ["a", "b", "c"] }))).toBe("too_many_items");
    expect(categoryOf(fail({ ...ok, items: [] }))).toBe("too_few_items");
    expect(categoryOf(fail({ ...ok, kind: "c" }))).toBe("invalid_enum");
    expect(categoryOf(fail({ ...ok, band: 12 }))).toBe("invalid_score");
    expect(categoryOf(fail({ ...ok, summary: 5 }))).toBe("wrong_type");
    expect(categoryOf(new Error("criteria must be fluency_coherence, ..."))).toBe("invalid_criterion");
  });
});

describe("test isolation", () => {
  it("only atlas_test_* databases count as test databases", async () => {
    const { isTestDatabase } = await import("../structured");
    expect(isTestDatabase("postgres://u:p@127.0.0.1:55437/atlas_test_abc")).toBe(true);
    expect(isTestDatabase("postgres://u:p@127.0.0.1:55437/atlas")).toBe(false);
    expect(isTestDatabase(undefined)).toBe(false);
  });
});
