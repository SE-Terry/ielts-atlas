import { expect, it } from "vitest";
import { normalizeKind } from "@/components/catalog/formats";
it("groups equivalent labels without guessing types from page headers", () => {
  expect(normalizeKind("TFNG")).toBe("True / False / Not Given");
  expect(normalizeKind("Academic Reading Sample Task – Matching Headings")).toBe(normalizeKind("headings"));
  expect(normalizeKind("Listening Sample Task – Matching 2")).toBe("Matching");
  expect(normalizeKind("Page 23 of 46   IELTS.org")).toBe("Other");
});
