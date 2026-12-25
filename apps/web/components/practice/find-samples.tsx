import type { Prompt } from "@atlas/contracts";
import { ExternalLink } from "lucide-react";
import { sampleSearch } from "@/lib/find-samples";
import { LinkButton } from "@/components/ui";

/** Opens a Google search made from the task. `remind` where the learner may not have written an answer yet. */
export function FindSamples({ prompt, remind }: { prompt: Prompt; remind?: boolean }) {
  const search = sampleSearch(prompt);
  if (!search) return null;
  return (
    <div className="mt-4">
      {/* The side column is narrower than the longer label just above the two-column width. */}
      <LinkButton href={search.href} target="_blank" rel="noopener noreferrer" className="max-w-full whitespace-normal!">
        {search.similar ? "Find similar samples on Google" : "Find samples on Google"}
        <ExternalLink aria-hidden className="size-4 shrink-0" />
        <span className="sr-only">(opens in a new tab)</span>
      </LinkButton>
      <p className="mt-2 text-sm text-ink-muted">
        {remind ? "Read them after you write your own answer. " : ""}Atlas has not checked these pages.
      </p>
    </div>
  );
}
