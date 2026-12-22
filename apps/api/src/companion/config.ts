import { config, preferences, providers } from "../assessments";
import { Problem } from "../routes";

/**
 * Phase 10A switch, off by default: record contexts, progress events, the Speaking examiner and
 * coaching. Subordinate to the existing AI switches and beta list, which stay in packages/ai.
 * With it off the tutor has its earlier page and prompt, under the stricter rules of Phase 10
 * (docs/phase10d-integration-handoff.md lists the differences).
 */
export const companion = {
  enabled: process.env.COMPANION_ENABLED === "true",
  /** A server that stops renewing an answer for this long has stopped working on it. */
  interruptedSeconds: 60,
  heartbeatMs: 5_000,
  /** How often an open stream looks for a change. */
  pollMs: 400,
  /** The public front door does not hold long requests: a stream ends and the page resumes it. */
  streamSeconds: 20,
  /** A local answer waits for assessments this long before it gives up. */
  queueMinutes: 15,
  queuePollMs: 3_000,
  maxAttempts: 3,
};

export function requireCompanion() {
  if (!companion.enabled) throw new Problem(503, "This part of IELTS Atlas is not switched on yet");
}

export type Preferences = Awaited<ReturnType<typeof preferences>>;
/** Google Gemini only with the learner's current consent; otherwise the model on this server. */
export const cloudAllowed = (p: Preferences) => p.cloudConsent && p.mode !== "local" && Boolean(providers.gemini);
export { config, preferences, providers };
