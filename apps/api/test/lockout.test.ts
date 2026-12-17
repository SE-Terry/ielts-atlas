import { expect, it } from "vitest";

it("locks an account for 15 minutes after 5 failures in 15 minutes, case-insensitively", async () => {
  const { lockout, pool } = await import("../../../packages/database");
  const email = `Someone-${Date.now()}@Example.test`;
  const t = 1_000_000;
  for (let i = 0; i < 4; i++) expect(lockout.fail(email, t + i * 1000)).toBe(false);
  expect(lockout.remaining(email, t + 5000)).toBe(0);
  expect(lockout.fail(email.toLowerCase(), t + 5000)).toBe(true);
  expect(lockout.remaining(email, t + 6000)).toBeGreaterThan(14 * 60);
  expect(lockout.remaining(email, t + 5000 + 15 * 60_000)).toBe(0);
  lockout.clear(email);
  // Failures spread over more than 15 minutes do not lock.
  for (let i = 0; i < 8; i++) expect(lockout.fail(email, t + i * 4 * 60_000)).toBe(false);
  await pool.end();
});
