import { expect, test } from "vitest";
import { PROFILES } from "../../../packages/ai/retrieval";
import { scenarios } from "../src/scenarios";

test("editorial scenarios use three prompts without recycling topics across sets",()=>{
  expect(scenarios.length).toBeGreaterThanOrEqual(10);
  expect(new Set(scenarios.flatMap(s=>s.ids)).size).toBe(scenarios.length*3);
  expect(new Set(scenarios.map(s=>s.topic)).size).toBe(scenarios.length);
});

test("both grounding routes retain module, task and external policy",()=>{
  const scope={module:"Academic",task:"task1",skill:"writing",external:true};
  for (const fn of [PROFILES.assessment_examples, PROFILES.assessment_feedback, PROFILES.general_tutor]) {
    expect(fn(scope).filters).toMatchObject(scope);
  }
});
