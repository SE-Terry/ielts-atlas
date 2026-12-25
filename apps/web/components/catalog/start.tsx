"use client";
import type { z } from "zod";
import type * as c from "@atlas/contracts";
import { useRouter } from "next/navigation";
import { messageOf } from "@/lib/api";
import { useHistory, useStartSession } from "@/lib/queries";
import { Button, LinkButton } from "@/components/ui";

/**
 * Start a practice session, or resume the open one for the same selection
 * instead of creating a duplicate.
 */
export function StartButton({
  body,
  label = "Start practice",
  variant = "primary",
  testMinutes,
}: {
  body: z.input<typeof c.start>;
  label?: string;
  variant?: "primary" | "secondary";
  /** Also offer test conditions: timed, ends automatically, Listening audio plays once. */
  testMinutes?: number;
}) {
  const router = useRouter();
  const start = useStartSession();
  const open = useHistory(body.skill, 0, 50);
  const key = JSON.stringify(body.selection.map((s) => [s.id, s.index ?? null]));
  const existing = open.data?.find(
    (s) => s.status === "in_progress" && JSON.stringify(s.selection.map((x) => [x.id, x.index])) === key,
  );
  if (existing)
    return (
      <LinkButton data-tour="start" href={`/practice/${existing.id}`} variant={variant}>
        Resume practice
      </LinkButton>
    );
  const go = (b: z.input<typeof c.start>) => start.mutate(b, { onSuccess: (p) => router.push(`/practice/${p.id}`) });
  return (
    <span data-tour="start" className="inline-flex flex-col items-start gap-1">
      <span className="inline-flex flex-wrap items-center gap-2">
        <Button variant={variant} busy={start.isPending && !start.variables?.seconds} disabled={start.isPending || open.isPending} onClick={() => go(body)}>
          {label}
        </Button>
        {testMinutes ? (
          <Button
            variant="secondary"
            busy={start.isPending && !!start.variables?.seconds}
            disabled={start.isPending || open.isPending}
            onClick={() => go({ ...body, seconds: testMinutes * 60 })}
            title={`Timed: ${testMinutes} minutes, ends automatically${body.skill === "listening" ? "; the recording plays once" : ""}`}
          >
            Start under test conditions
          </Button>
        ) : null}
      </span>
      {testMinutes ? (
        <span className="text-xs text-ink-muted">
          Test conditions: {testMinutes} minutes, handed in automatically{body.skill === "listening" ? ", the recording plays once" : ""}.
        </span>
      ) : null}
      {start.error ? (
        <span role="alert" className="text-sm text-wrong">
          {messageOf(start.error)}
        </span>
      ) : null}
    </span>
  );
}
