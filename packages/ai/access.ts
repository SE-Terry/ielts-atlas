import type { AIConfig } from "./config";

export type AIFeature = "writing" | "speaking" | "tutor" | "enrichment";

/**
 * Server-side AI eligibility for one learner. A feature is on only when the master switch,
 * the feature's own switch and the beta allowlist all allow it. Speaking also needs the
 * recording infrastructure (SPEAKING_AUDIO_ENABLED). Disabling never deletes anything:
 * existing submissions, results and conversations stay readable.
 */
export function aiAccess(config: AIConfig, owner: string) {
  const on = (list: string[]) => list.includes("*") || list.includes(owner);
  const listed = on(config.AI_BETA_USERS);
  const eligible = config.AI_ENABLED && listed;
  return {
    eligible,
    writing: eligible && config.AI_WRITING_ENABLED,
    speaking: eligible && config.AI_SPEAKING_ENABLED && config.SPEAKING_AUDIO_ENABLED,
    // While the companion is tried by some learners, the others have no tutor: not the earlier one either.
    tutor: eligible && config.AI_TUTOR_ENABLED && (!config.COMPANION_ENABLED || on(config.COMPANION_USERS)),
    enrichment: eligible && config.AI_VOCABULARY_ENRICHMENT_ENABLED,
    companion: config.COMPANION_ENABLED && on(config.COMPANION_USERS),
  } satisfies Record<AIFeature | "eligible" | "companion", boolean>;
}

/**
 * Whether the reviewer on this server may read a Task 1 visual, or its reviewed description, for this learner: the
 * owner's switch is on and the learner has the companion. So a pilot stays with its learners. The cloud has rules of
 * its own (assessment/evidence.ts).
 */
export function localVisuals(config: AIConfig, owner: string) {
  const access = aiAccess(config, owner);
  return access.eligible && access.companion && config.AI_PRACTICE_VISUAL_LOCAL_ENABLED;
}

/**
 * Version of the notice on sending text to Google Gemini that a learner agrees to today: Writing answers and tutor
 * questions. The notice before it named Writing answers only. Who agreed to that one keeps the cloud reviewer, and the
 * tutor stays on this server until the learner agrees to the new one. Bump it when what is sent or to whom changes.
 *
 * Not bumped on 2026-12-26, when the pictures Atlas drew joined the official samples: they say nothing about a learner.
 * The owner decided that the notice names them and nobody is asked again.
 */
export const CLOUD_CONSENT_VERSION = "cloud-2026-12-23";
export const WRITING_CONSENTS = ["cloud-2026-12-17", CLOUD_CONSENT_VERSION];
/** The same list as a PostgreSQL text array. */
export const WRITING_CONSENTS_SQL = `{${WRITING_CONSENTS.join(",")}}`;

/**
 * Version of the voice-recording notice a learner agrees to before any recording is sent to
 * Google Gemini (docs/ai-privacy.md). Bump it when what is sent or to whom changes.
 */
export const AUDIO_CONSENT_VERSION = "audio-2026-12-19";
