"use client";
import { type Course, type LearnNote, type LearnState, learnNote } from "@atlas/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Label, Select } from "@/components/ui";
import { api, messageOf } from "@/lib/api";
import { learnKey, type outline } from "@/lib/learn";

type Step = ReturnType<typeof outline>[number];
export function scopes(course: Course, { unit, lesson, activity }: Step) {
  const base = `${course.id}:${course.version}:`;
  const choices = [
    { scope: `${base}lesson:${lesson.id}`, label: `Lesson · ${lesson.title}` },
    { scope: `${base}activity:${activity.id}`, label: `Activity · ${activity.title}` },
    { scope: `${base}unit:${unit.id}`, label: `Unit · ${unit.title}` },
  ];
  if (activity.word)
    choices.push({
      scope: `${base}vocabulary:${activity.word.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      label: `Vocabulary · ${activity.word}`,
    });
  return choices;
}

export function Notes({ course, step, notes }: { course: Course; step: Step; notes: LearnNote[] }) {
  return <NoteEditor choices={scopes(course, step)} notes={notes} />;
}

export function NoteEditor({
  choices,
  notes,
}: {
  choices: { scope: string; label: string }[];
  notes: LearnNote[];
}) {
  const [index, setIndex] = useState(0);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const client = useQueryClient();
  const save = useMutation({
    scope: { id: "workbook-notes" },
    mutationFn: (note: LearnNote) =>
      api<LearnNote>("learn/note", { method: "PUT", body: note, schema: learnNote }),
    onSuccess: (note) => {
      client.setQueryData<LearnState>(
        learnKey,
        (state) =>
          state && {
            ...state,
            notes: [...(note.body ? [note] : []), ...state.notes.filter((n) => n.scope !== note.scope)],
          },
      );
      setEdits((prev) =>
        !note.body || prev[note.scope]?.trim() === note.body ? { ...prev, [note.scope]: note.body } : prev,
      );
      setConfirm(false);
    },
  });
  const { scope } = choices[index];
  const original = notes.find((n) => n.scope === scope)?.body ?? "";
  const value = edits[scope] ?? original;
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queued = useRef<LearnNote | null>(null);
  const { mutate } = save;
  function persist(note: LearnNote) {
    if (pending.current) clearTimeout(pending.current);
    queued.current = null;
    mutate(note);
  }
  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
      if (queued.current) mutate(queued.current);
    },
    [mutate],
  );
  return (
    <section data-tour="lesson-notes" className="space-y-3">
      <h2 className="font-bold">Private notes</h2>
      <div>
        <Label htmlFor="scope">Attach to</Label>
        <Select
          id="scope"
          disabled={save.isPending}
          value={index}
          onChange={(e) => {
            if (queued.current) persist(queued.current);
            setIndex(Number(e.target.value));
            setConfirm(false);
            save.reset();
          }}
        >
          {choices.map((item, i) => (
            <option value={i} key={item.scope}>
              {item.label}
              {notes.some((n) => n.scope === item.scope) ? " (saved)" : ""}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="note">Your note</Label>
        <textarea
          id="note"
          rows={4}
          disabled={save.isPending && !save.variables?.body}
          className="w-full rounded-md border border-rule-strong bg-surface p-3"
          maxLength={12000}
          value={value}
          onChange={(e) => {
            const body = e.target.value.trim();
            if (pending.current) clearTimeout(pending.current);
            queued.current = null;
            if (body && (body !== original || save.isPending)) {
              queued.current = { scope, body };
              pending.current = setTimeout(() => persist({ scope, body }), 1200);
            }
            setEdits({ ...edits, [scope]: e.target.value });
            save.reset();
            setConfirm(false);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {confirm ? (
          <>
            <Button
              size="sm"
              disabled={save.isPending}
              variant="danger"
              onClick={() => persist({ scope, body: "" })}
            >
              Confirm deletion
            </Button>
            <Button size="sm" disabled={save.isPending} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              disabled={save.isPending || !value.trim() || original === value}
              busy={save.isPending}
              onClick={() => persist({ scope, body: value.trim() })}
            >
              {save.error ? "Retry save" : "Save note"}
            </Button>
            {original && (
              <Button size="sm" variant="quiet" disabled={save.isPending} onClick={() => setConfirm(true)}>
                Delete note
              </Button>
            )}
          </>
        )}
      </div>
      {save.error ? (
        <p role="alert" className="text-wrong">
          Note not saved. {messageOf(save.error)}
        </p>
      ) : save.isSuccess ? (
        <p role="status" className="flex items-center gap-1 text-sm text-primary-ink">
          <Check aria-hidden className="size-4" />
          {original ? "Note saved" : "Note deleted"}
        </p>
      ) : null}
    </section>
  );
}
