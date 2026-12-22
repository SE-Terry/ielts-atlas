import { type Activity, type PracticeReference, practiceReference, type Workbook } from "@atlas/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Label, LinkButton, Select } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { isOpenAssessment } from "@/lib/queries";
import { useWorkbookChange } from "@/lib/learn";

type PracticeChoice = { practiceId: string; skill: string; started: string; status: string };
export function RelatedPractice({ session, activity }: { session: Workbook; activity: Activity }) {
  const change = useWorkbookChange(session.id);
  const links = session.links.filter((l) => l.activity === activity.id);
  return (
    <PracticeList
      links={links}
      skill={activity.practice}
      pending={change.isPending}
      error={change.error}
      save={(practiceId, ok) =>
        change.mutate({ action: "update", activity: activity.id, practiceId }, { onSuccess: ok })
      }
    />
  );
}

export function PagePractice({ book, asset, page }: { book: string; asset: string; page: number }) {
  const client = useQueryClient();
  const key = ["page-practice", book, asset, page];
  const url = `textbooks/${book}/practices`;
  const schema = practiceReference.array();
  const links = useQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: ({ signal }) =>
      api<PracticeReference[]>(`${url}?asset=${asset}&page=${page}`, { schema, signal }),
  });
  const update = useMutation({
    mutationFn: ({ practiceId, method }: { practiceId: string; method: "PUT" | "DELETE" }) =>
      api<PracticeReference[]>(url, { method, schema, body: { practiceId, page, asset } }),
    onMutate: () => client.cancelQueries({ queryKey: key }),
    onSuccess: (result) => client.setQueryData(key, result),
  });
  return (
    <PracticeList
      links={links.data ?? []}
      pending={update.isPending || links.isPending}
      error={update.error ?? links.error}
      remove={(practiceId) => update.mutate({ practiceId, method: "DELETE" })}
      save={(practiceId, ok) => update.mutate({ practiceId, method: "PUT" }, { onSuccess: ok })}
    />
  );
}

function PracticeList({
  skill,
  links,
  pending,
  error,
  save,
  remove,
}: {
  skill?: string;
  links: PracticeReference[];
  pending: boolean;
  error: unknown;
  save: (id: string, ok: () => void) => void;
  remove?: (id: string) => void;
}) {
  const [id, setId] = useState("");
  const query = useQuery({
    queryKey: ["learn-practices"],
    queryFn: () => api<PracticeChoice[]>("learn/practices"),
    staleTime: 0,
  });
  const choices = query.data?.filter(
    (p) => (!skill || p.skill.toLowerCase() === skill) && !links.some((l) => l.practiceId === p.practiceId),
  );
  return (
    <section className="space-y-3">
      <h2 className="font-bold">Related practice</h2>
      {skill && (
        <LinkButton size="sm" href={`/${skill}`}>
          Explore {skill}
        </LinkButton>
      )}
      {links.map((link) => (
        <div className="flex flex-wrap gap-2" key={link.practiceId}>
          <LinkButton size="sm" href={`/practice/${link.practiceId}`}>
            Open {link.skill} · {link.status}
          </LinkButton>
          {link.assessmentId && isOpenAssessment(link.status) && (
            <p role="status">Estimated assessment time: {link.skill === "speaking" ? "5–15" : "10–25"} minutes.</p>
          )}
          {link.assessmentId ? (
            <LinkButton size="sm" href={`/assessments/${link.assessmentId}`}>
              {isOpenAssessment(link.status)
                ? "Track assessment"
                : "View assessment"}
            </LinkButton>
          ) : null}
          {remove && (
            <Button variant="quiet" size="sm" disabled={pending} onClick={() => remove(link.practiceId)}>
              Unlink
            </Button>
          )}
        </div>
      ))}
      {choices?.length ? (
        <div>
          <Label htmlFor="practice">Link a recent session</Label>
          <Select id="practice" value={id} onChange={(e) => setId(e.target.value)} disabled={pending}>
            <option value="">Choose a session</option>
            {choices.map((p) => (
              <option key={p.practiceId} value={p.practiceId}>
                {p.skill} · {new Date(p.started).toLocaleString()} · {p.status}
              </option>
            ))}
          </Select>
          <Button
            className="mt-2"
            size="sm"
            disabled={!id || pending}
            onClick={() => save(id, () => setId(""))}
          >
            Link practice
          </Button>
        </div>
      ) : null}
      {query.error || error ? (
        <p role="alert" className="text-wrong">
          {messageOf(query.error ?? error)}
        </p>
      ) : null}
    </section>
  );
}
