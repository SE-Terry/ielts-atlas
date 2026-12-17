import type { z } from "zod";

/** A failed API call, carrying the backend's status and message. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
  get offline() {
    return this.status === 0;
  }
}

type Init = Omit<RequestInit, "body"> & { body?: unknown; schema?: z.ZodType };

/**
 * Same-origin request to the learning API. Paths are relative to /api/v1 and are
 * forwarded by the web server to the loopback backend, so the browser never needs
 * to know where the backend runs.
 */
export async function api<T>(path: string, { body, schema, headers, ...init }: Init = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/${path}`, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "The study server could not be reached. Check your connection and try again.");
  }
  const text = await response.text();
  const json = text ? safeJson(text) : null;
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") sessionExpired();
    const message =
      json && typeof json === "object" && "error" in json ? String(json.error) : response.statusText;
    throw new ApiError(response.status, message || "Request failed");
  }
  if (schema) {
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiError(502, "The server sent data this page does not understand.");
    return parsed.data as T;
  }
  return json as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

let redirecting = false;
function sessionExpired() {
  if (redirecting || window.location.pathname === "/login") return;
  redirecting = true;
  const next = window.location.pathname + window.location.search;
  window.location.assign(`/login?expired=1&next=${encodeURIComponent(next)}`);
}

/** Build a query string, dropping empty values. */
export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : "";
}

/** Authenticated URL for an approved asset or a rendered PDF page. */
export const assetUrl = (id: string, page?: number | null) =>
  `/api/v1/assets/${id}/content${page ? `?page=${page}` : ""}`;

export function messageOf(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return "This item is not available in the current catalogue.";
    if (error.status === 409) return "This session is already closed or its time has expired.";
    if (error.status >= 500) return "The study server had a problem. Try again in a moment.";
    return error.message;
  }
  return "Something went wrong. Try again.";
}
