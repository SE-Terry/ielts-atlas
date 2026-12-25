import { tutorAliveSeconds } from "../../../../packages/ai/workload";
import { aiAccess } from "../../../../packages/ai/access";
import { geminiPause } from "../../../../packages/ai/budget";
import { config, preferences, providers } from "../assessments";
import { Problem } from "../routes";

/**
 * Phase 10A switch, off by default: record contexts, progress events, the Speaking examiner and
 * coaching, for the learners in COMPANION_USERS. Subordinate to the existing AI switches and beta list,
 * which stay in packages/ai.
 * With it off the tutor has its earlier page and prompt, under the stricter rules of Phase 10
 * (docs/phase10d-integration-handoff.md lists the differences).
 */
export const companion = {
  enabled: config.COMPANION_ENABLED,
  /** A server that stops renewing an answer for this long has stopped working on it. */
  interruptedSeconds: tutorAliveSeconds,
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

export const hasCompanion = (owner: string) => companion.enabled && aiAccess(config, owner).companion;
export function requireCompanion(owner: string) {
  if (!hasCompanion(owner)) throw new Problem(503, "This part of IELTS Atlas is not switched on yet");
}

export type Preferences = Awaited<ReturnType<typeof preferences>>;
/** Google Gemini only if the learner agreed to the notice that names tutor questions; otherwise the model on this server. */
export const cloudAllowed = (p: Preferences) => p.tutorConsent && p.mode !== "local" && Boolean(providers.gemini);
/** Until when Gemini rests for a learner whose questions it would answer. The model on this server answers meanwhile. */
export const pauseFor = async (p: Preferences) => (cloudAllowed(p) ? geminiPause(config) : null);
export { config, preferences, providers };
