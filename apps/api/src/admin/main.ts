import { log, pool } from "../../../../packages/database";
import { adminEnv } from "./env";
import { startAdmin } from "./server";

const server = await startAdmin();
log.info({ port: adminEnv.ADMIN_API_PORT }, "Admin API listening on loopback");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    server.close(() => void pool.end());
  });
