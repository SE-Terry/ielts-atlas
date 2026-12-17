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
}: {
  body: z.input<typeof c.start>;
  label?: string;
  variant?: "primary" | "secondary";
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
      <LinkButton href={`/practice/${existing.id}`} variant={variant}>
        Resume practice
      </LinkButton>
    );
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant={variant}
        busy={start.isPending}
        disabled={start.isPending || open.isPending}
        onClick={() => start.mutate(body, { onSuccess: (p) => router.push(`/practice/${p.id}`) })}
      >
        {label}
      </Button>
      {start.error ? (
        <span role="alert" className="text-sm text-wrong">
          {messageOf(start.error)}
        </span>
      ) : null}
    </span>
  );
}
