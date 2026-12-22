import type { AuthorityV1, DecisionV1, PurposeV1, TutorEventV1 } from "../contracts/ai";
import { BudgetExceeded } from "./budget";
import { ProviderError, type Capabilities } from "./types";

export function decide(
  purpose: PurposeV1,
  authority: AuthorityV1,
  options: {
    local?: Capabilities;
    gemini?: Capabilities;
    mode?: "dual" | "cloud" | "local";
    audioConsent?: boolean;
    deterministic?: boolean;
    needsImage?: boolean;
    structuredAlternative?: boolean;
  },
): DecisionV1 {
  if (!authority.owner || authority.owner !== authority.subject)
    throw new ProviderError("policy", "auth", "Learner context denied");
  const formal = purpose === "writing" || purpose === "speaking";
  if (!formal && options.deterministic) return { providers: [], reason: "deterministic" };
  const localOnly = authority.localOnly || purpose === "textbook" || options.mode === "local";
  const eligible = (c?: Capabilities) =>
    !!c?.text && (!options.needsImage || c.image || options.structuredAlternative);
  const providers: DecisionV1["providers"] = [];
  if (
    !localOnly &&
    authority.cloudConsent &&
    options.gemini?.external &&
    eligible(options.gemini) &&
    (purpose !== "speaking" || (options.audioConsent && options.gemini.audio))
  )
    providers.push("gemini");
  if (
    (formal || !providers.length) &&
    (!formal || options.mode !== "cloud") &&
    !options.local?.external &&
    eligible(options.local)
  )
    providers.push("local");
  return { providers, reason: !providers.length ? "unavailable" : formal ? "formal" : "single" };
}

/** Validated output only. The first events can be emitted before inference starts. */
export async function* tutorEvents(
  id: string,
  signal: AbortSignal,
  generate: (signal: AbortSignal) => Promise<string>,
): AsyncGenerator<TutorEventV1> {
  let seq = 0;
  const next = () => ({ v: 1 as const, id, seq: seq++ });
  try {
    signal.throwIfAborted();
    yield { ...next(), type: "queued" };
    signal.throwIfAborted();
    yield { ...next(), type: "generating" };
    signal.throwIfAborted();
    const text = await generate(signal);
    for (const chunk of text.match(/[\s\S]{1,160}/gu) ?? []) {
      signal.throwIfAborted();
      yield { ...next(), type: "delta", text: chunk };
    }
    signal.throwIfAborted();
    yield { ...next(), type: "complete" };
  } catch (e) {
    if (signal.aborted || (e instanceof ProviderError && e.kind === "cancelled"))
      yield { ...next(), type: "cancelled" };
    else
      yield {
        ...next(),
        type: "failed",
        reason:
          e instanceof BudgetExceeded
            ? "quota"
            : e instanceof ProviderError && e.kind === "auth"
              ? "restricted"
              : e instanceof ProviderError && e.kind === "invalid_output"
                ? "invalid_output"
                : "unavailable",
      };
  }
}
