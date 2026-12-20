import { z } from "zod";

/** Settings for the private admin API only. The learner API never reads these. */
export const adminEnv = z
  .object({
    ADMIN_API_PORT: z.coerce.number().int().min(1).max(65535),
    // The one browser origin of the admin portal (the tailnet Serve URL, or loopback in development).
    ADMIN_ORIGIN: z.url(),
    // Distinct from AUTH_SECRET: a learner session cookie can never be verified by the admin API.
    ADMIN_AUTH_SECRET: z.string().min(32),
    ADMIN_STAGING_ROOT: z.string().startsWith("/"),
    ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(24).default(8),
    ADMIN_UPLOAD_MAX_GB: z.coerce.number().positive().max(64).default(12),
    // Free space that must remain on the staging disk after an upload.
    ADMIN_UPLOAD_RESERVE_GB: z.coerce.number().min(1).default(20),
    TEXTBOOK_ROOT: z.string().startsWith("/").optional(),
    // Optional: run the intake with this Python (absolute path) and the checkout's src/ instead of `uv run`.
    ADMIN_INTAKE_PYTHON: z.string().regex(/^\/[\w./-]+$/).optional(),
    ATLAS_BACKUP_DIR: z.string().startsWith("/").optional(),
    ATLAS_AI_BACKUP_DIR: z.string().startsWith("/").optional(),
    LEARNER_WEB_URL: z.url().default("http://127.0.0.1:3000"),
    LEARNER_API_URL: z.url().default("http://127.0.0.1:3100"),
  })
  .refine((e) => e.ADMIN_AUTH_SECRET !== process.env.AUTH_SECRET, {
    message: "ADMIN_AUTH_SECRET must differ from AUTH_SECRET",
  })
  .parse(process.env);
