"use client";
import * as c from "@atlas/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, qs } from "./api";
import { examMessage } from "./exams";

/** The companion's refusals carry their reason ("closed while a section of your mock exam is running"). */
export const said = examMessage;

// Contexts in links --------------------------------------------------------------------------
/** A link that opens the tutor on one of the learner's records. The server checks the record again. */
export function tutorHref(ref: c.ContextRef) {
  const { type, ...rest } = ref;
  return `/tutor${qs({ about: type, ...rest })}`;
}
export function refFrom(params: { get(name: string): string | null }): c.ContextRef | null {
  const type = params.get("about");
  if (!type) return null;
  const page = params.get("page");
  const parsed = c.contextRef.safeParse({
    type,
    id: params.get("id"),
    ...(params.get("item") ? { item: params.get("item") } : {}),
    ...(params.get("activity") ? { activity: params.get("activity") } : {}),
    ...(page ? { page: Number(page) } : {}),
  });
  return parsed.success ? parsed.data : null;
}

// Text ---------------------------------------------------------------------------------------
export type Block = { kind: "text"; text: string } | { kind: "list"; ordered: boolean; items: string[] };
/** The little structure tutor answers use: paragraphs and simple lists. Everything else stays text. */
export function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const item = bullet ?? numbered;
    const last = out.at(-1);
    if (item) {
      const ordered = Boolean(numbered);
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(item[1]);
      else out.push({ kind: "list", ordered, items: [item[1]] });
    } else if (line.trim()) out.push({ kind: "text", text: line.replace(/^#+\s*/, "").trim() });
  }
  return out;
}
export type Exchange = { question: c.TutorMessage; answer: c.TutorMessage | null };
export function exchanges(messages: c.TutorMessage[]): Exchange[] {
  const out: Exchange[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ question: m, answer: null });
    else if (out.length) out[out.length - 1].answer = m;
  }
  return out;
}

// Live answers -------------------------------------------------------------------------------
/** `seq` is the last event taken. -1: none yet. */
export type Live = { text: string; seq: number; end: "complete" | "failed" | "cancelled" | null };
export const NO_EVENTS: Live = { text: "", seq: -1, end: null };
/** Takes the next event of this message. One that was already taken, skips ahead or belongs elsewhere changes nothing. */
export function applyEvent(live: Live, id: string, e: c.TutorEvent): Live {
  if (e.id !== id || live.end) return live;
  const ends = e.type === "complete" || e.type === "failed" || e.type === "cancelled";
  // A stop or a failure may come after progress that was never sent.
  if (e.seq !== live.seq + 1 && !(e.type !== "complete" && ends && e.seq > live.seq)) return live;
  return { text: e.type === "delta" ? live.text + e.text : live.text, seq: e.seq, end: ends ? (e.type as Live["end"]) : null };
}
/** Complete events from what has arrived, and the unfinished rest. */
export function readEvents(buffer: string): { events: c.TutorEvent[]; rest: string } {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: c.TutorEvent[] = [];
  for (const p of parts) {
    const data = p.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
    if (!data) continue;
    try {
      const parsed = c.tutorEvent.safeParse(JSON.parse(data));
      if (parsed.success) events.push(parsed.data);
    } catch {}
  }
  return { events, rest };
}
/**
 * Follow an answer until it ends. The front door ends long requests, so each stream is short and the
 * next goes on after the last event received. The text in the events has passed its checks; the stored
 * conversation, with its sources, is read again at the end. When streaming fails, polling finds it.
 */
export function useLiveAnswer(message: { id: string; attempt: number } | null, onDone: () => void) {
  const [live, setLive] = useState<Live>(NO_EVENTS);
  const done = useRef(onDone);
  done.current = onDone;
  const id = message?.id;
  const attempt = message?.attempt;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt starts its events from the beginning
  useEffect(() => {
    let now = NO_EVENTS;
    setLive(now);
    if (!id) return;
    const stop = new AbortController();
    void (async () => {
      for (let failures = 0; failures < 4 && !stop.signal.aborted; ) {
        try {
          const r = await fetch(`/api/v1/tutor/messages/${id}/events${qs({ after: now.seq })}`, { signal: stop.signal, cache: "no-store", credentials: "same-origin" });
          if (!r.ok || !r.body) return;
          const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "";
          for (;;) {
            const { value, done: end } = await reader.read();
            if (end) break;
            const read = readEvents(buffer + value);
            buffer = read.rest;
            for (const e of read.events) now = applyEvent(now, id, e);
            if (read.events.length) {
              failures = 0;
              setLive(now);
            }
            if (now.end) return done.current();
          }
        } catch {
          failures++;
        }
        if (!stop.signal.aborted) await new Promise((r) => setTimeout(r, failures ? 1000 * failures : 400));
      }
    })();
    return () => stop.abort();
  }, [id, attempt]);
  return live;
}

// Tutor --------------------------------------------------------------------------------------
const tutorKey = { status: ["tutor", "status"], list: ["tutor", "list"], one: (id: string) => ["tutor", "detail", id] } as const;
export const useTutorStatus = () => useQuery({ queryKey: tutorKey.status, queryFn: () => api<c.TutorStatus>("tutor/status", { schema: c.tutorStatus }), staleTime: 30_000 });
/** Everything Phase 10A adds is hidden until the server switches it on, and while an exam is running. */
export function useCompanion() {
  const { data: s, isPending: pending } = useTutorStatus();
  return { pending, on: Boolean(s?.companion), tutor: Boolean(s?.companion && s.available), exam: Boolean(s?.exam) };
}
export const useContextCard = (ref: c.ContextRef | null) =>
  useQuery({ queryKey: ["tutor", "context", ref], queryFn: () => api<c.ContextCard>("tutor/context", { method: "POST", body: { context: ref }, schema: c.contextCard }), enabled: Boolean(ref), retry: false });

function useStore() {
  const client = useQueryClient();
  return (d: c.TutorDetail) => {
    client.setQueryData(tutorKey.one(d.id), d);
    client.invalidateQueries({ queryKey: tutorKey.list });
    client.invalidateQueries({ queryKey: tutorKey.status });
  };
}
export function useAsk() {
  const store = useStore();
  // One key per question: sending again after a lost response finds the same answer instead of buying another.
  const pending = useRef<{ requestId: string; body: string } | null>(null);
  return useMutation({
    mutationFn: (body: { conversation?: string; message: string; context?: c.ContextRef }) => {
      const key = JSON.stringify(body);
      if (pending.current?.body !== key) pending.current = { requestId: crypto.randomUUID(), body: key };
      return api<c.TutorDetail>("tutor/messages", { method: "POST", body: { ...body, requestId: pending.current.requestId }, schema: c.tutorDetail });
    },
    onSuccess: (d) => {
      pending.current = null;
      store(d);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status > 0 && e.status < 500) pending.current = null;
    },
  });
}
export function useRetryAnswer() {
  const store = useStore();
  return useMutation({ mutationFn: (message: string) => api<c.TutorDetail>(`tutor/messages/${message}/retry`, { method: "POST", body: {}, schema: c.tutorDetail }), onSuccess: store });
}
export function useStopAnswer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (conversation: string) => api(`tutor/conversations/${conversation}/cancel`, { method: "POST", body: {} }),
    // 404: it had already finished. Either way the stored conversation says what happened.
    onError: (e) => {
      if (!(e instanceof ApiError && e.status === 404)) return;
      client.invalidateQueries({ queryKey: ["tutor"] });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["tutor"] }),
  });
}
export function useEditConversation() {
  const store = useStore();
  return useMutation({ mutationFn: ({ id, ...body }: { id: string; title?: string; context?: c.ContextRef | null }) => api<c.TutorDetail>(`tutor/conversations/${id}`, { method: "PUT", body, schema: c.tutorDetail }), onSuccess: store });
}
export function useDeleteConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`tutor/conversations/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: tutorKey.one(id) });
      client.invalidateQueries({ queryKey: tutorKey.list });
    },
  });
}

// Coaching -----------------------------------------------------------------------------------
export const useCoaching = (enabled: boolean) => useQuery({ queryKey: ["coaching"], queryFn: () => api<c.Coaching>("coaching", { schema: c.coaching }), enabled, staleTime: 60_000 });
export const useExamReview = (exam: string, enabled: boolean) =>
  useQuery({ queryKey: ["coaching", "exam", exam], queryFn: () => api<c.ExamReview>(`coaching/exams/${exam}`, { schema: c.examReview }), enabled, refetchInterval: (q) => (q.state.data && !q.state.data.complete ? 20_000 : false) });
export function useDecide(exam?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { key: string; decision: "accepted" | "dismissed"; schedule?: boolean }) =>
      api<{ href: string | null; scheduled: boolean; message: string; coaching: c.Coaching }>("coaching/decisions", { method: "POST", body: { ...body, ...(exam ? { exam } : {}) }, schema: c.coachingOutcome }),
    onSuccess: (r) => {
      client.setQueryData(["coaching"], r.coaching);
      if (exam) client.invalidateQueries({ queryKey: ["coaching", "exam", exam] });
      if (r.scheduled) client.invalidateQueries({ queryKey: ["learning"] });
    },
  });
}

// Virtual examiner ---------------------------------------------------------------------------
const interviewKey = (id: string) => ["interview", id] as const;
export const useInterviewLobby = (enabled: boolean) => useQuery({ queryKey: ["interview", "lobby"], queryFn: () => api<c.InterviewLobby>("speaking/examiner", { schema: c.interviewLobby }), enabled });
export const useInterview = (id: string) => useQuery({ queryKey: interviewKey(id), queryFn: () => api<c.Interview>(`speaking/interviews/${id}`, { schema: c.interview }), retry: false });
export const useStartInterview = () => useMutation({ mutationFn: (body: { mode: "guided" | "interview"; topic?: string }) => api<c.Interview>("speaking/interviews", { method: "POST", body, schema: c.interview }) });
export function useMoveInterview(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: c.InterviewMove | "end") => (step === "end" ? api<c.Interview>(`speaking/interviews/${id}/end`, { method: "POST", body: {}, schema: c.interview }) : api<c.Interview>(`speaking/interviews/${id}/move`, { method: "POST", body: step, schema: c.interview })),
    onSuccess: (i) => {
      client.setQueryData(interviewKey(id), i);
      if (i.phase === "done") for (const k of ["history", "progress", "coaching"]) client.invalidateQueries({ queryKey: [k] });
    },
    // Another window moved on: show the place it reached.
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) client.invalidateQueries({ queryKey: interviewKey(id) });
    },
  });
}
