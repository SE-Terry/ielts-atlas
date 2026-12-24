import type { GenerateRequest } from "../types";
import { MockAIProvider } from "./mock";

/**
 * Scripted providers for end-to-end tests of the assessment pipeline (never for real use:
 * the worker accepts them only against a test database). They read the prompt, quote the
 * learner's actual response, and return schema-valid reviews, cross-reviews and
 * consolidations. The two providers disagree by one band on the first criterion, so the
 * cross-review path runs.
 */
function responseOf(request: GenerateRequest) {
  const text = request.messages.map((m) => m.parts.map((p) => (p.kind === "text" ? p.text : "")).join("")).join("\n");
  const m = /CANDIDATE RESPONSE[^\n]*\n<<<([0-9a-f]{8})\n([\s\S]*?)\n>>>\1/.exec(text);
  return { text, response: m?.[2] ?? "" };
}

function firstWords(response: string, n: number) {
  return response.split(/\s+/).filter(Boolean).slice(0, n).join(" ");
}

function reply(provider: "gemini" | "local") {
  return (request: GenerateRequest) => {
    const { text, response } = responseOf(request);
    const t1 = /Writing Task 1/.test(text) && !/Writing Task 2/.test(text);
    const ids = [t1 ? "task_achievement" : "task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"];
    const quote = firstWords(response, 4);
    if (request.system.startsWith("You are IELTS Atlas's study tutor")) {
      const question = /PRACTICE QUESTIONS \(data\):\n([^:\n(]+):/.exec(text)?.[1] ?? null;
      const cites = text.includes("[R1]") ? ["R1"] : [];
      return JSON.stringify({
        answer: `${provider} scripted tutor answer.${cites.length ? " See the official guidance [R1]. An invalid citation [R99] is removed." : ""}`,
        citations: [...cites, "R99"],
        questionLinks: question ? [question, "not-offered-id"] : ["not-offered-id"],
      });
    }
    if (text.includes("SPEAKING PART")) {
      const ids = ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"];
      const hears = !text.includes("You cannot hear the recording");
      return JSON.stringify({
        criteria: ids.map((criterion) => ({
          criterion,
          band: criterion === "pronunciation" && !hears ? null : provider === "gemini" ? 6.5 : 6,
          rationale: `${provider} scripted speaking rationale.`,
          evidence: [],
          strengths: ["Relevant answer"],
          weaknesses: ["Short answer"],
        })),
        improvements: [{ said: "I like it very much", better: "I'm really keen on it", why: "More natural and varied." }],
        priorities: ["Extend answers with a reason and an example."],
        summary: `${provider} scripted speaking summary.`,
        limitations: ["Scripted test output, not a real assessment."],
      });
    }
    if (text.includes("Write the consolidated report"))
      return JSON.stringify({
        criteria: ids.map((criterion, i) => ({ criterion, band: i === 0 ? 6.5 : 6, agreement: i === 0 ? "resolved" : "agreed", basis: "Both reviewers' evidence supports this band." })),
        summary: "A clear position with relevant ideas; accuracy and range of grammar limit the band.",
        priorities: ["Develop each main idea with a specific example.", "Check subject–verb agreement."],
        annotationQuotes: [quote],
        disagreements: [],
        limitations: ["Scripted test output, not a real assessment."],
      });
    if (text.includes("REVIEW A (yours)"))
      return JSON.stringify({
        criteria: ids.map((criterion, i) => ({ criterion, band: i === 0 ? 6.5 : 6, changed: i === 0, justification: "Re-read the evidence.", evidence: [quote] })),
        rejectedAnnotations: [],
      });
    return JSON.stringify({
      criteria: ids.map((criterion, i) => ({
        criterion,
        band: i === 0 ? (provider === "gemini" ? 7 : 6) : 6,
        rationale: `${provider} test rationale for ${criterion}.`,
        evidence: [quote],
        strengths: ["Clear position"],
        weaknesses: ["Limited development"],
      })),
      annotations: [{ category: "grammar", quote, suggestion: `${quote} (revised)`, explanation: "Scripted example annotation.", severity: "minor" }],
      priorities: ["Develop ideas with examples."],
      summary: `${provider} scripted summary.`,
      limitations: ["Scripted test output, not a real assessment."],
    });
  };
}

export const scriptedProviders = () => ({
  gemini: new MockAIProvider("gemini", [reply("gemini")], { external: true, image: true, audio: true }, "gemini-scripted", 300),
  local: new MockAIProvider("local", [reply("local")], { external: false }, "local-scripted", 300),
});
