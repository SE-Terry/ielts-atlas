"use client";
import { type AssessmentSummary, assessmentSummary, type Submission } from "@atlas/contracts";
import * as E from "@atlas/contracts/exams";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveState } from "@/components/practice/chrome";
import { ApiError, api, messageOf, qs } from "./api";
import { backup } from "./practice";
import { isOpenAssessment } from "./queries";

/** Exam conflicts carry a specific reason ("This section is closed…"), so show the server's own words. */
export const examMessage = (e: unknown) => (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.message ? e.message : messageOf(e));

export const examKeys = { modes: ["exams", "modes"], list: ["exams", "list"], one: (id: string) => ["exams", "one", id] } as const;
export const useExamModes = () => useQuery({ queryKey: examKeys.modes, queryFn: () => api<E.ExamCatalogue>("exams/modes", { schema: E.examCatalogue }), staleTime: 60_000 });
export const useExams = () => useQuery({ queryKey: examKeys.list, queryFn: () => api<E.ExamSummary[]>(`exams${qs({ limit: 30 })}`, { schema: E.examSummary.array() }) });

/** Polls only while AI estimates are being prepared. */
export const useExam = (id: string) =>
  useQuery({
    queryKey: examKeys.one(id),
    queryFn: () => api<E.ExamDetail>(`exams/${id}`, { schema: E.examDetail }),
    refetchInterval: (q) => {
      const a = q.state.data?.results?.assess;
      return a?.requested && a.running + a.waiting > 0 ? 20_000 : false;
    },
  });

/** All AI feedback of a learner: the assessments, and the answers of a mock exam that are still to be sent and have none yet. */
export const useFeedback = () =>
  useQuery({
    queryKey: ["assessments", "with-waiting"],
    queryFn: async () => {
      const [waiting, sent] = await Promise.all([
        api<E.WaitingAnswer[]>("exams/waiting", { schema: E.waitingAnswer.array() }),
        api<AssessmentSummary[]>(`assessments${qs({ limit: 50 })}`, { schema: assessmentSummary.array() }),
      ]);
      // One may be sent between the two replies.
      return { sent, waiting: waiting.filter((w) => !sent.some((a) => a.session === w.session && a.area === w.area)) };
    },
    refetchInterval: (q) => (q.state.data && (q.state.data.waiting.length || q.state.data.sent.some((a) => isOpenAssessment(a.status))) ? 15_000 : false),
  });

export function useCreateExam() {
  const client = useQueryClient();
  // One request id per press: a retry after a lost response opens the same exam, never a second one.
  const request = useRef<string | null>(null);
  return useMutation({
    mutationFn: (body: Omit<E.ExamCreate, "request">) => {
      request.current ??= crypto.randomUUID();
      return api<E.ExamDetail>("exams", { method: "POST", body: { ...body, request: request.current }, schema: E.examDetail });
    },
    onSuccess: (exam) => {
      request.current = null;
      client.setQueryData(examKeys.one(exam.id), exam);
      client.invalidateQueries({ queryKey: examKeys.list });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status > 0) request.current = null;
    },
  });
}

/** start | submit | end | assess: each answers with the whole exam, which replaces the cached one. */
export function useExamAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body = {} }: { path: string; body?: unknown }) => api<E.ExamDetail>(`exams/${id}/${path}`, { method: "POST", body, schema: E.examDetail }),
    onSuccess: (exam) => {
      client.setQueryData(examKeys.one(id), exam);
      client.invalidateQueries({ queryKey: examKeys.list });
      if (exam.status === "completed") for (const k of ["history", "progress", "learning", "assessments"]) client.invalidateQueries({ queryKey: [k] });
    },
  });
}

type Heard = NonNullable<E.ComponentProgress["heard"]>;
/** The later of two listening positions: the recording never goes back. */
export function laterHeard(a?: Heard, b?: Heard): Heard | undefined {
  if (!a || !b) return a ?? b;
  if (a.ended !== b.ended) return a.ended ? a : b;
  if (a.clip !== b.clip) return a.clip > b.clip ? a : b;
  return a.at >= b.at ? a : b;
}

/** Compare payloads whatever order the database returned their keys in. */
const canonical = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${canonical(x)}`).join(",")}}` : JSON.stringify(v ?? null);

type Local<T> = { value: T; progress: E.ComponentProgress; revision: number; unconfirmed: string[] };

/**
 * Answers and position of an open exam section.
 * - Every change is copied to this device at once, then saved to the server after a short pause.
 * - Each save names the revision it is based on. A stale revision means either that an earlier
 *   save arrived but its reply was lost (carry on) or that another window saved (stop and say so).
 */
export function useExamDraft<T>({ exam, active, initial, toPayload, onClosed }: { exam: string; active: E.ExamActive; initial: T; toPayload: (v: T) => Submission; onClosed: () => void }) {
  const key = `exam:${active.practice}`;
  const [value, setValue] = useState<T>(initial);
  const [progress, setProgressState] = useState<E.ComponentProgress>(active.progress);
  const [state, setState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<number | null>(active.revision > 0 ? Date.now() : null);
  const [recovered, setRecovered] = useState(false);
  const [conflict, setConflict] = useState(false);
  const latest = useRef(value);
  const place = useRef(progress);
  const revision = useRef(active.revision);
  const unconfirmed = useRef<string[]>([]);
  const dirty = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<{ id: ReturnType<typeof setTimeout>; due: number } | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const refs = useRef({ toPayload, onClosed });
  refs.current = { toPayload, onClosed };

  const keep = useCallback(() => backup.write(key, { value: latest.current, progress: place.current, revision: revision.current, unconfirmed: unconfirmed.current } satisfies Local<T>), [key]);
  const path = `exams/${exam}/sections/${active.position}/draft`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: schedule only works through refs
  const save = useCallback(async (): Promise<void> => {
    if (inflight.current) await inflight.current;
    if (stopped.current || !dirty.current) return;
    const run = (async () => {
      const payload = refs.current.toPayload(latest.current);
      dirty.current = false;
      unconfirmed.current = [...unconfirmed.current, canonical(payload)].slice(-3);
      keep();
      setState("saving");
      try {
        const r = await api<{ revision: number }>(path, { method: "PUT", body: { revision: revision.current, payload, progress: place.current }, schema: E.examSaved });
        revision.current = r.revision;
        unconfirmed.current = [];
        keep();
        setSavedAt(Date.now());
        setState(dirty.current ? "dirty" : "saved");
      } catch (e) {
        dirty.current = true;
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 409 || status === 404) {
          stopped.current = true;
          refs.current.onClosed();
        } else if (status === 412) {
          const now = await api<E.ExamDetail>(`exams/${exam}`, { schema: E.examDetail }).catch(() => null);
          if (!now) return schedule(5000);
          if (now.active?.practice === active.practice && unconfirmed.current.includes(canonical(now.active.payload))) {
            revision.current = now.active.revision;
            schedule(0);
          } else {
            stopped.current = true;
            if (now.active?.practice === active.practice) setConflict(true);
            else refs.current.onClosed();
          }
        } else {
          setState(status === 0 ? "offline" : "error");
          schedule(6000);
        }
      }
    })();
    inflight.current = run.finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, [exam, path, keep, active.practice]);
  const saveRef = useRef(save);
  saveRef.current = save;

  /** Save in at most `ms`; an earlier planned save is never pushed back by a later one with `lazy`. */
  function schedule(ms: number, lazy = false) {
    const due = Date.now() + ms;
    if (timer.current && lazy && timer.current.due <= due) return;
    if (timer.current) clearTimeout(timer.current.id);
    const id = setTimeout(() => {
      timer.current = null;
      void saveRef.current();
    }, ms);
    timer.current = { due, id };
  }

  const update = (next: (prev: T) => T) => {
    latest.current = next(latest.current);
    setValue(latest.current);
    dirty.current = true;
    keep();
    if (!stopped.current) setState("dirty");
    schedule(1200);
  };
  /** Where the learner is. `lazy` is for the recording's position, which changes all the time. */
  const move = (patch: E.ComponentProgress, lazy = false) => {
    const heard = laterHeard(place.current.heard, patch.heard);
    place.current = { ...place.current, ...patch, ...(heard ? { heard } : {}) };
    setProgressState(place.current);
    dirty.current = true;
    keep();
    schedule(lazy ? 8000 : 2000, lazy);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: once per section
  useEffect(() => {
    const local = backup.read<Local<T>>(key)?.value;
    if (local && typeof local.revision === "number") {
      const heard = laterHeard(active.progress.heard, local.progress.heard);
      if (heard) place.current = { ...place.current, heard };
      // Newer here than on the server: same revision, or our last save arrived without us hearing back.
      const mine = local.revision === active.revision || local.unconfirmed.includes(canonical(active.payload));
      if (mine && canonical(refs.current.toPayload(local.value)) !== canonical(refs.current.toPayload(initial))) {
        latest.current = local.value;
        setValue(local.value);
        dirty.current = true;
        setRecovered(true);
        schedule(300);
      }
      setProgressState(place.current);
    }
    const flush = () => void saveRef.current();
    const hidden = () => document.visibilityState === "hidden" && flush();
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current && !stopped.current && canonical(refs.current.toPayload(latest.current)) !== canonical(active.payload)) e.preventDefault();
    };
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", warn);
      if (timer.current) clearTimeout(timer.current.id);
    };
  }, [key]);

  return {
    value, update, progress, move, state, savedAt, recovered, conflict,
    payload: () => refs.current.toPayload(latest.current),
    /** Wait for a save in progress, then stop saving: the section is being handed in. */
    settle: async () => {
      if (timer.current) clearTimeout(timer.current.id);
      await inflight.current?.catch(() => undefined);
    },
    done: () => {
      stopped.current = true;
      backup.clear(key);
    },
  };
}
export type ExamDraft<T> = ReturnType<typeof useExamDraft<T>>;

/**
 * Hand in a section. The server accepts it once however often it is sent, so a lost connection is
 * simply retried; when the time ran out, it retries by itself.
 */
export function useHandIn(exam: string, active: E.ExamActive, draft: Pick<ExamDraft<unknown>, "payload" | "settle" | "done">) {
  const action = useExamAction(exam);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const handIn = async (automatic = false): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    await draft.settle();
    try {
      await action.mutateAsync({ path: `sections/${active.position}/submit`, body: { payload: draft.payload() } });
      draft.done();
      return true;
    } catch (e) {
      const offline = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
      setError(offline ? "The server could not be reached. Your answers are kept on this device." : examMessage(e));
      if (automatic && offline)
        setTimeout(() => {
          if (!gone.current) void handIn(true);
        }, 5000);
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { handIn, busy, error };
}
