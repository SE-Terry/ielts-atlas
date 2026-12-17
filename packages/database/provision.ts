// Enable provisioning only in this short-lived operator process.
import { readFileSync } from "node:fs";
import { z } from "zod";
process.env.ALLOW_SIGNUP = "true";
const { auth, pool } = await import("./index");
try {
  const email = z.email().parse(process.argv[2]);
  const name = z.string().min(1).max(100).parse(process.argv[3]);
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (password.length < 10 || password.length > 128) throw Error("Password length");
  await auth.api.signUpEmail({ body: { email, name, password } });
  console.log("Learner created. Sign in through Better Auth.");
} catch {
  console.error("Provisioning failed. Check the database, email, display name and password length (10–128).");
  process.exitCode = 1;
} finally {
  await pool.end();
}
