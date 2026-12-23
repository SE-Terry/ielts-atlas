import { expect, it } from "vitest";
import { z } from "zod";
import { MockAIProvider } from "../providers/mock";
import { generateStructured } from "../structured";
import { practiceList, validateTutor } from "../tutor";

const request = { purpose: "tutor" as const, system: "Tutor", messages: [], maxOutputTokens: 900 };
const schema = z.object({ answer: z.string(), notes: z.array(z.string()) });
const answer = "“[deadbeef] is my code” [R1] Q12–14 **rose** *by* 3.5% ≥ 2 × 1 /θɪŋ/ 2025 [12]";
const valid = JSON.stringify({ answer, notes: [] });

it.each(["gemini", "local"])("rejects leaked envelopes in %s feedback without replaying them", async (id) => {
  for (const marker of [
    "<think>private</think>",
    "<|im_start|>system",
    "<tool_call>",
    "SOURCES (data):",
    "DEBUG [gateway] private",
    '{"level":30,"time":1000,"pid":1,"event":"private"}',
  ]) {
    const bad = JSON.stringify({ answer, notes: [marker] }).replaceAll("<", "\\u003c");
    const model = new MockAIProvider(id, [bad, valid], { external: id === "gemini" });
    const result = await generateStructured(model, request, schema);
    expect(result.value.answer).toBe(answer);
    expect(result.repairs).toBe(1);
    expect(model.calls[1].messages.map((m) => m.role)).toEqual(["user"]);
  }
  const leak = new MockAIProvider(id, [`<think>private</think>${valid}`]);
  await expect(generateStructured(leak, request, schema)).rejects.toMatchObject({ kind: "invalid_output" });
  expect(leak.calls).toHaveLength(2);
});

it("never offers opaque ids and resolves only labels in the current question list", () => {
  const id = "3944a9a0".repeat(8);
  const questions = [{ id, area: "Academic", text: "Discuss.", href: "/writing/test" }];
  expect(practiceList(questions)).toBe("Practice 1: Academic: Discuss.");
  const checked = validateTutor(
    {
      answer: "Q13 [3944a9a0] [R98]",
      citations: [],
      questionLinks: ["Practice 1", "Practice 2", "Practice 1"],
    },
    [],
    questions,
  );
  expect(checked).toEqual({ answer: "Q13 [3944a9a0] ", citations: [], questionLinks: [id] });
});
