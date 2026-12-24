"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { api, fmt, useWaiting, useWrite } from "@/lib/api";
import { Button, Card, ConfirmButton, ErrorBox, Notice } from "./ui";

type Person = { id: string; name: string; email: string };

/**
 * Approve or decline one request from the sign-up form. What follows is called with the answer of the server, not as a
 * callback of the button: the list is read again at once, and the row with its buttons is gone by then.
 */
export function Answer({ person, onApproved, onDeclined }: { person: Person; onApproved?: () => void; onDeclined?: () => void }) {
  const send = (answer: "approve" | "decline", then?: () => void) => () => api(`/users/${person.id}/${answer}`, { method: "POST", json: {} }).then(then);
  const approve = useWrite(send("approve", onApproved), [["users"], ["user", person.id], ["audit"], ["overview"]]);
  const decline = useWrite(send("decline", onDeclined), [["users"], ["audit"], ["overview"]]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" busy={approve.isPending} aria-label={`Approve ${person.name}`} onClick={() => approve.mutate(undefined)}>
        Approve
      </Button>
      <ConfirmButton label="Decline" name={person.name} title={`Decline ${person.name}?`} confirm="Decline" busy={decline.isPending} onConfirm={() => decline.mutate(undefined)}>
        <p className="text-sm">The request of {person.email} is removed. They are not told, and they can ask again.</p>
      </ConfirmButton>
      <ErrorBox error={approve.error ?? decline.error} />
    </div>
  );
}

/** Everybody who waits, first come first. Nothing is shown while nobody does. */
export function Requests() {
  const waiting = useWaiting();
  const [last, setLast] = useState<string | null>(null);
  const said = useRef<HTMLDivElement>(null);
  // The button that was pressed disappears with its row: go on at the message instead of at the top of the page.
  const say = (text: string) => { setLast(text); said.current?.focus(); };
  if (waiting.isError) return <div className="mb-5"><ErrorBox error={waiting.error} retry={() => waiting.refetch()} /></div>;
  const people = [...(waiting.data ?? [])].sort((a, b) => a.created.localeCompare(b.created));
  return (
    <>
      <div ref={said} role="status" tabIndex={-1} className="outline-none">{last ? <div className="mb-5"><Notice>{last}</Notice></div> : null}</div>
      {people.length ? (
        <Card title={`Waiting for approval (${people.length})`} className="mb-5">
          <ul className="divide-y divide-rule">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Link href={`/users/${p.id}`} className="font-semibold break-words text-primary-ink hover:underline">{p.name}</Link>
                  <p className="text-sm break-all text-ink-muted">{p.email}</p>
                  <p className="text-xs text-ink-muted">Asked {fmt.ago(p.created)}</p>
                </div>
                <Answer
                  person={p}
                  onApproved={() => say(`${p.name} can sign in now. Atlas sends no email, so let them know.`)}
                  onDeclined={() => say(`The request of ${p.name} was declined and removed.`)}
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
