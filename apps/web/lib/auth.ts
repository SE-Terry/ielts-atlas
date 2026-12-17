/** Better Auth endpoints, reached through the same-origin /api/auth proxy. */
async function post(path: string, body: unknown) {
  return fetch(`/api/auth/${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function signIn(email: string, password: string) {
  let r: Response;
  try {
    r = await post("sign-in/email", { email, password, rememberMe: true });
  } catch {
    return { ok: false as const, message: "The study server could not be reached. Check your connection." };
  }
  if (r.ok) return { ok: true as const };
  if (r.status === 429) return { ok: false as const, message: "Too many attempts. Wait a minute, then try again." };
  if (r.status === 401 || r.status === 400)
    return { ok: false as const, message: "That email and password do not match an account." };
  if (r.status === 403) return { ok: false as const, message: "This address is not allowed to sign in. Open the app from its usual address." };
  return { ok: false as const, message: "Sign-in failed because of a server problem. Try again shortly." };
}

export async function signOut() {
  await post("sign-out", {}).catch(() => undefined);
}

export const SESSION_COOKIES = ["__Secure-better-auth.session_token", "better-auth.session_token"];
