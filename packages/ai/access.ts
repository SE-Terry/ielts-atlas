import type { AIConfig } from "./config";

export type AIFeature = "writing" | "speaking" | "tutor" | "enrichment";

/**
 * Server-side AI eligibility for one learner. A feature is on only when the master switch,
 * the feature's own switch and the beta allowlist all allow it. Speaking also needs the
 * recording infrastructure (SPEAKING_AUDIO_ENABLED). Disabling never deletes anything:
 * existing submissions, results and conversations stay readable.
 */
export function aiAccess(config: AIConfig, owner: string) {
  const listed = config.AI_BETA_USERS.includes("*") || config.AI_BETA_USERS.includes(owner);
  const eligible = config.AI_ENABLED && listed;
  return {
    eligible,
    writing: eligible && config.AI_WRITING_ENABLED,
    speaking: eligible && config.AI_SPEAKING_ENABLED && config.SPEAKING_AUDIO_ENABLED,
    tutor: eligible && config.AI_TUTOR_ENABLED,
    enrichment: eligible && config.AI_VOCABULARY_ENRICHMENT_ENABLED,
  } satisfies Record<AIFeature | "eligible", boolean>;
}

/**
 * Version of the voice-recording notice a learner agrees to before any recording is sent to
 * Google Gemini (docs/ai-privacy.md). Bump it when what is sent or to whom changes.
 */
export const AUDIO_CONSENT_VERSION = "audio-2026-12-19";
