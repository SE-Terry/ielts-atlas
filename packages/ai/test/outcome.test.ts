import { expect, it } from "vitest";
import { assessmentHandlers, writingHandlers } from "../assessment/service";
import { disclosure } from "../assessment/evidence";
import { aiConfigSchema } from "../config";
import type { Job } from "../orchestrator";

const ctx = { config: aiConfigSchema.parse({}), providers: {} } as unknown as Parameters<typeof writingHandlers>[0];
const all = assessmentHandlers(ctx);
const job = (skill: string, mode: string) => ({ id: "j", owner: "o", skill, mode }) as unknown as Job;
const one = { dual: false, criteria: [{ agreement: "single", providerBands: { local: 6, gemini: null } }] };

for (const skill of ["writing", "speaking"]) {
  it(`${skill}: one review is a complete report when only one was asked for`, () => {
    for (const mode of ["local", "cloud"]) {
      const status = all.outcome(job(skill, mode), one, 1);
      expect([mode, status]).toEqual([mode, "completed"]);
      expect(disclosure(skill, "Academic Writing Task 2", status, []).partial).toBe(false);
    }
  });
  it(`${skill}: one review is a partial report when two were asked for`, () => {
    const status = all.outcome(job(skill, "dual"), one, 1);
    expect(status).toBe("partially_completed");
    expect(disclosure(skill, "Academic Writing Task 2", status, []).partial).toBe(true);
  });
}
it("two reviews that disagree are still marked as uncertain", () => {
  const two = (agreement: string) => ({ dual: true, criteria: [{ agreement }] });
  expect(all.outcome(job("writing", "dual"), two("unresolved"), 2)).toBe("completed_with_uncertainty");
  expect(all.outcome(job("writing", "dual"), two("agreed"), 2)).toBe("completed");
});
