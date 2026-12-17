import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql, type SQL } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { z } from "zod";
import pino from "pino";
export const env = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    API_PORT: z.coerce.number().int().min(1).max(65535),
    AUTH_SECRET: z.string().min(32),
    AUTH_BASE_URL: z.url(),
    ALLOWED_ORIGINS: z.string().transform((x) => x.split(",").map((s) => z.url().parse(s.trim()))),
    DATASET_ROOT: z.string().min(1),
    ASSET_ROOT: z.string().min(1),
    ALLOW_SIGNUP: z.enum(["true", "false"]).default("false"),
  })
  .parse(process.env);
export const log = pino();
export const pool = new Pool({ connectionString: env.DATABASE_URL, options: "-c timezone=UTC" });
export const db = drizzle(pool);
export type Connection = Pick<typeof db, "execute">;
export async function rows<T extends Record<string, unknown> = Record<string, unknown>>(
  q: SQL,
  c: Connection = db,
) {
  return (await c.execute<T>(q)).rows;
}
export const auth = betterAuth({
  database: pool,
  secret: env.AUTH_SECRET,
  baseURL: env.AUTH_BASE_URL,
  trustedOrigins: env.ALLOWED_ORIGINS,
  emailAndPassword: { enabled: true, disableSignUp: env.ALLOW_SIGNUP !== "true", minPasswordLength: 10 },
  rateLimit: { enabled: true, storage: "memory" },
  advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip"] } },
});
export { sql };
