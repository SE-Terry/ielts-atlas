"use client";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: { path: string; message: string }[] | unknown,
  ) {
    super(message);
  }
}

/**
 * Every request goes to this origin (/api/admin, forwarded to the loopback admin API). Writes carry
 * the X-Atlas-Admin header the API requires; a 401 returns to sign-in.
 */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`/api/admin${path}`, {
    credentials: "same-origin",
    ...rest,
    headers: {
      ...(json !== undefined ? { "content-type": "application/json" } : {}),
      ...(rest.method && rest.method !== "GET" ? { "x-atlas-admin": "1" } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login")) {
    location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    throw new ApiError(401, "Signed out");
  }
  const body = res.headers.get("content-type")?.includes("json") ? await res.json().catch(() => null) : null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? body?.message ?? `Request failed (${res.status})`, body?.detail);
  return body as T;
}

export function useApi<T>(key: QueryKey, path: string | null, opts: { refetchInterval?: number | false } = {}) {
  return useQuery<T, ApiError>({
    queryKey: key,
    queryFn: () => api<T>(path as string),
    enabled: path !== null,
    refetchInterval: opts.refetchInterval,
  });
}

/** People who asked for an account on the site. The menu, the overview and the Users page share it; it looks again every minute. */
export const useWaiting = () => useApi<{ id: string; name: string; email: string; created: string }[]>(["users", "waiting"], "/users?status=pending", { refetchInterval: 60_000 });

/** A write that refreshes the given query keys when it succeeds. */
export function useWrite<I, O = unknown>(fn: (input: I) => Promise<O>, invalidate: QueryKey[] = []) {
  const qc = useQueryClient();
  return useMutation<O, ApiError, I>({
    mutationFn: fn,
    onSuccess: () => Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}

export const qs = (o: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const fmt = {
  date: (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—"),
  time: (v: string | null | undefined) => (v ? new Date(v).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"),
  ago(v: string | null | undefined) {
    if (!v) return "never";
    const s = (Date.now() - new Date(v).getTime()) / 1000;
    if (s < 90) return "just now";
    if (s < 5400) return `${Math.round(s / 60)} min ago`;
    if (s < 129600) return `${Math.round(s / 3600)} h ago`;
    return `${Math.round(s / 86400)} days ago`;
  },
  bytes(n: number | string | null | undefined) {
    const v = Number(n ?? 0);
    if (!v) return "0 B";
    const u = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(u.length - 1, Math.floor(Math.log(v) / Math.log(1024)));
    return `${(v / 1024 ** i).toFixed(i < 2 ? 0 : 1)} ${u[i]}`;
  },
  duration(sec: number | null | undefined) {
    if (sec === null || sec === undefined) return "—";
    const s = Math.round(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
  },
  usd: (n: number | null | undefined) => `$${Number(n ?? 0).toFixed(2)}`,
  n: (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString(),
};
