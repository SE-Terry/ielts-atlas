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

const failed = (message: string) => ({ ok: false as const, message });
const said = async (r: Response): Promise<{ code?: unknown; message?: unknown; error?: unknown }> => (await r.json().catch(() => null)) ?? {};

/** The answer, or in words why there is none. */
async function reach(path: string, body: unknown, timeoutMs: number) {
  try {
    return await post(path, body, AbortSignal.timeout(timeoutMs));
  } catch (e) {
    const slow = e instanceof DOMException && e.name === "TimeoutError";
    return failed(slow ? "The study server took too long to answer. Try again." : "The study server could not be reached. Check your connection.");
  }
}

export async function signIn(email: string, password: string, timeoutMs = 20_000) {
  const r = await reach("sign-in/email", { email, password, rememberMe: true }, timeoutMs);
  if (!(r instanceof Response)) return r;
  if (r.ok) return { ok: true as const };
  if (r.status === 429) {
    // A locked account answers with its own sentence; the limits per address say how long in a header.
    const { message } = await said(r);
    const locked = typeof message === "string" && message.startsWith("Too many failed attempts for this account");
    return failed(locked ? message : `Too many attempts. Wait ${waitText(r.headers)}, then try again.`);
  }
  if (r.status === 401 || r.status === 400) return failed("That email and password do not match an account.");
  if (r.status === 403) {
    // Said only to somebody who gave the right password (activeOnly in packages/database).
    const { code, message } = await said(r);
    if (code === "ACCOUNT_PENDING") return { ...failed(String(message)), waiting: true };
    return failed(code === "ACCOUNT_INACTIVE" ? String(message) : "This address is not allowed to sign in. Open the app from its usual address.");
  }
  return failed("Sign-in failed because of a server problem. Try again shortly.");
}

/** Asks for an account. `ok` says the request arrived, not whether the address was new: the server does not tell. */
export async function signUp(name: string, email: string, password: string, timeoutMs = 20_000) {
  const r = await reach("sign-up/request", { name, email, password }, timeoutMs);
  if (!(r instanceof Response)) return r;
  if (r.ok) return { ok: true as const };
  const { code, error } = await said(r);
  if (code === "SIGN_UP_FULL" || code === "SIGN_UP_CLOSED") return failed(String(error));
  if (r.status === 429) return failed(`Too many requests from your connection. Wait ${waitText(r.headers)}, then try again.`);
  if (r.status === 400) return failed("Check your name and email address, then try again.");
  if (r.status === 403) return failed("This address cannot be used to create an account. Open the app from its usual address.");
  return failed("Your account could not be created because of a server problem. Try again shortly.");
}

export async function signOut() {
  await post("sign-out", {}).catch(() => undefined);
}

export const SESSION_COOKIES = ["__Secure-better-auth.session_token", "better-auth.session_token"];
