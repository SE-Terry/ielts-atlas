"use client";
import { api, fmt, useApi, useWrite } from "@/lib/api";
import { Button, Card, ErrorBox, Loading, Notice, PageHeader, Pill } from "@/components/ui";

type Me = { id: string; name: string; email: string; sessions: { id: string; created: string; expires: string; agent: string | null; current: boolean }[]; learnerUrl: string | null };

/** "Chrome on Linux" from a user agent; the full text stays in the tooltip. */
function browserName(agent: string | null) {
  if (!agent) return "Unknown browser";
  const pick = (list: [RegExp, string][]) => list.find(([r]) => r.test(agent))?.[1];
  const app = pick([[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/Firefox\/|FxiOS/, "Firefox"], [/Chrome\/|CriOS/, "Chrome"], [/Safari\//, "Safari"]]);
  const system = pick([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/Linux/, "Linux"]]);
  return app ? `${app}${system ? ` on ${system}` : ""}` : agent.slice(0, 40);
}

export default function SettingsPage() {
  const me = useApi<Me>(["me"], "/me");
  const revoke = useWrite(() => api<{ revoked: number }>("/me/sessions/revoke-others", { method: "POST", json: {} }), [["me"]]);
  if (me.isPending) return <Loading />;
  if (me.isError) return <ErrorBox error={me.error} />;
  const others = me.data.sessions.filter((s) => !s.current).length;
  return (
    <>
      <PageHeader title="Settings" lede={`Signed in as ${me.data.name} (${me.data.email}).`} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card
          title="Your admin sessions"
          actions={
            <Button disabled={!others} busy={revoke.isPending} onClick={() => revoke.mutate(undefined)}>
              Sign out other sessions
            </Button>
          }
        >
          {revoke.data ? <Notice>{revoke.data.revoked} other session(s) ended.</Notice> : null}
          <ErrorBox error={revoke.error} />
          <ul className="mt-2 divide-y divide-rule text-sm">
            {me.data.sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold" title={s.agent ?? undefined}>{browserName(s.agent)}</span>
                  <span className="text-xs text-ink-muted">
                    Signed in {fmt.time(s.created)} · expires {fmt.time(s.expires)}
                  </span>
                </span>
                {s.current ? <Pill tone="good">This browser</Pill> : null}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-muted">Admin sessions last 8 hours and are separate from your learner sign-in.</p>
        </Card>
        <Card title="About this portal">
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            <li>Reachable only on the private tailnet; it is not part of the public learner site.</li>
            <li>Change your own password from the learner app, or ask another owner to reset it on the Users page.</li>
            <li>AI budgets, the AI switches and service settings live in server configuration files and are shown read-only.</li>
            {me.data.learnerUrl ? (
              <li>
                Learner app:{" "}
                <a className="text-primary-ink underline" href={me.data.learnerUrl} target="_blank" rel="noreferrer">
                  {me.data.learnerUrl}
                </a>
              </li>
            ) : null}
          </ul>
        </Card>
      </div>
    </>
  );
}
