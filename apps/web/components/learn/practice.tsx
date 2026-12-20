import type { Activity, Workbook } from "@atlas/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Label, LinkButton, Select } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { useWorkbookChange } from "@/lib/learn";

type PracticeChoice = { practiceId: string; skill: string; started: string; status: string };
export function RelatedPractice({ session, activity }: { session: Workbook; activity: Activity }) {
  const change = useWorkbookChange(session.id);
  const [id, setId] = useState("");
  const query = useQuery({
    queryKey: ["learn-practices"],
    queryFn: () => api<PracticeChoice[]>("learn/practices"),
    staleTime: 0,
  });
  const links = session.links.filter((l) => l.activity === activity.id);
  const choices = query.data?.filter(
    (p) => p.skill.toLowerCase() === activity.practice && !links.some((l) => l.practiceId === p.practiceId),
  );
  return (
    <section className="space-y-3">
      <h2 className="font-bold">Related practice</h2>
      <LinkButton size="sm" href={`/${activity.practice}`}>
        Explore {activity.practice}
      </LinkButton>
      {links.map((link) => (
        <div className="flex flex-wrap gap-2" key={link.practiceId}>
          <LinkButton size="sm" href={`/practice/${link.practiceId}`}>
            Open practice · {link.status}
          </LinkButton>
          {link.assessmentId ? (
            <LinkButton size="sm" href={`/assessments/${link.assessmentId}`}>
              View assessment
            </LinkButton>
          ) : null}
        </div>
      ))}
      {choices?.length ? (
        <div>
          <Label htmlFor="practice">Link a recent session</Label>
          <Select
            id="practice"
            value={id}
            onChange={(e) => setId(e.target.value)}
            disabled={change.isPending}
          >
            <option value="">Choose a session</option>
            {choices.map((p) => (
              <option key={p.practiceId} value={p.practiceId}>
                {new Date(p.started).toLocaleString()} · {p.status}
              </option>
            ))}
          </Select>
          <Button
            className="mt-2"
            size="sm"
            disabled={!id || change.isPending}
            onClick={() =>
              change.mutate(
                { action: "update", activity: activity.id, practiceId: id },
                { onSuccess: () => setId("") },
              )
            }
          >
            Link practice
          </Button>
        </div>
      ) : null}
      {query.error || change.error ? (
        <p role="alert" className="text-wrong">
          {messageOf(query.error ?? change.error)}
        </p>
      ) : null}
    </section>
  );
}
