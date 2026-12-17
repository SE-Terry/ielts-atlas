import "server-only";
import { cookies } from "next/headers";
import type { z } from "zod";

const base = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3100";

/** Server-side GET to the backend with the learner's own session cookie. */
export async function serverApi<T>(path: string, schema?: z.ZodType): Promise<{ status: number; data?: T }> {
  const jar = await cookies();
  try {
    const r = await fetch(`${base}/api/v1/${path}`, {
      headers: { cookie: jar.toString() },
      cache: "no-store",
    });
    if (!r.ok) return { status: r.status };
    const json = await r.json();
    return { status: 200, data: (schema ? schema.parse(json) : json) as T };
  } catch {
    return { status: 0 };
  }
}
