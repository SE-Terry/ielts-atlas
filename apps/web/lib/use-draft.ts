"use client";
import type { Submission } from "@atlas/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveState } from "@/components/practice/chrome";
import { ApiError, api } from "./api";
import { backup } from "./practice";

/**
 * Draft persistence for an in-progress session.
 * - Every change is copied to localStorage immediately (survives refresh, crashes, offline).
 * - After a pause the draft is sent to PUT /practice/:id/draft; the status shows the real outcome.
 * - Leaving the page with changes the server has not confirmed triggers the browser's warning.
 */
export function useDraft<T>({
  session,
  initial,
  serverUpdated,
  toSubmission,
  enabled,
  delay = 1500,
}: {
  session: string;
  initial: T;
  serverUpdated: string | null;
  toSubmission: (value: T) => Submission;
  enabled: boolean;
  delay?: number;
}) {
  const [value, setValue] = useState<T>(initial);
  const [state, setState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<number | null>(serverUpdated ? Date.parse(serverUpdated) : null);
  const [recovered, setRecovered] = useState(false);
  const latest = useRef(value);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const dirty = useRef(false);
  const serialize = useRef(toSubmission);
  serialize.current = toSubmission;

  // Recover a newer local copy (for example, typed while offline or just before a crash).
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once per session
  useEffect(() => {
    if (!enabled) return;
    const local = backup.read<T>(session);
    const serverAt = serverUpdated ? Date.parse(serverUpdated) : 0;
    if (local && local.at > serverAt + 1000 && JSON.stringify(local.value) !== JSON.stringify(initial)) {
      setValue(local.value);
      latest.current = local.value;
      dirty.current = true;
      setRecovered(true);
      setState("dirty");
      schedule();
    }
  }, [session, enabled]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryLater only schedules through refs
  const save = useCallback(async () => {
    if (!enabled || !dirty.current) return;
    if (inflight.current) await inflight.current;
    const snapshot = latest.current;
    dirty.current = false;
    setState("saving");
    const run = api(`practice/${session}/draft`, { method: "PUT", body: serialize.current(snapshot) })
      .then(() => {
        setSavedAt(Date.now());
        setState(dirty.current ? "dirty" : "saved");
      })
      .catch((e: unknown) => {
        dirty.current = true;
        setState(e instanceof ApiError && e.offline ? "offline" : "error");
        // 409 means the session closed elsewhere; stop retrying and let the page refetch.
        if (!(e instanceof ApiError && e.status === 409)) retryLater();
        else throw e;
      })
      .finally(() => {
        inflight.current = null;
      });
    inflight.current = run.catch(() => undefined);
    return run;
  }, [enabled, session]);

  const saveRef = useRef(save);
  saveRef.current = save;
  function schedule(ms = delay) {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => saveRef.current().catch(() => undefined), ms);
  }
  function retryLater() {
    schedule(8000);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: schedule only reads refs
  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        latest.current = v;
        backup.write(session, v);
        dirty.current = true;
        return v;
      });
      setState("dirty");
      schedule();
    },
    [session],
  );

  // Warn before leaving with work the server has not confirmed; flush on hide.
  useEffect(() => {
    if (!enabled) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current || inflight.current) {
        e.preventDefault();
      }
    };
    const hidden = () => {
      if (document.visibilityState === "hidden" && dirty.current) saveRef.current().catch(() => undefined);
    };
    const online = () => dirty.current && saveRef.current().catch(() => undefined);
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("online", online);
      if (pending.current) clearTimeout(pending.current);
    };
  }, [enabled]);

  const flush = useCallback(async () => {
    if (pending.current) clearTimeout(pending.current);
    await saveRef.current();
  }, []);

  return {
    value,
    update,
    state,
    savedAt,
    recovered,
    flush,
    isDirty: () => dirty.current,
    clearBackup: () => backup.clear(session),
  };
}
