/** Better Auth endpoints, reached through the same-origin /api/auth proxy. */
async function post(path: string, body: unknown, signal?: AbortSignal) {
  return fetch(`/api/auth/${path}`, {
    method: "POST",
    signal,
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** How long to wait, in words, from the header of the web server or of the sign-in service. */
export function waitText(headers: Headers) {
  const seconds = Number(headers.get("retry-after") ?? headers.get("x-retry-after"));
  if (!Number.isFinite(seconds) || seconds <= 0) return "a few minutes";
  if (seconds <= 60) return "a minute";
  return `${Math.ceil(seconds / 60)} minutes`;
}

export async function signIn(email: string, password: string, timeoutMs = 20_000) {
  let r: Response;
  try {
    r = await post("sign-in/email", { email, password, rememberMe: true }, AbortSignal.timeout(timeoutMs));
  } catch (e) {
    const slow = e instanceof DOMException && e.name === "TimeoutError";
    return {
      ok: false as const,
      message: slow
        ? "The study server took too long to answer. Try again."
        : "The study server could not be reached. Check your connection.",
    };
  }
  if (r.ok) return { ok: true as const };
  if (r.status === 429) {
    // A locked account answers with its own sentence; the limits per address say how long in a header.
    const body = await r.json().catch(() => null);
    const locked = typeof body?.message === "string" && body.message.startsWith("Too many failed attempts for this account");
    return { ok: false as const, message: locked ? (body.message as string) : `Too many attempts. Wait ${waitText(r.headers)}, then try again.` };
  }
  if (r.status === 401 || r.status === 400)
    return { ok: false as const, message: "That email and password do not match an account." };
  if (r.status === 403) return { ok: false as const, message: "This address is not allowed to sign in. Open the app from its usual address." };
  return { ok: false as const, message: "Sign-in failed because of a server problem. Try again shortly." };
}

export async function signOut() {
  await post("sign-out", {}).catch(() => undefined);
}

export const SESSION_COOKIES = ["__Secure-better-auth.session_token", "better-auth.session_token"];
