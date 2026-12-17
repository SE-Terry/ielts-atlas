import { env, pool, log } from "../../../packages/database";
import { application } from "./app";
const app = await application();
await app.listen(env.API_PORT, "127.0.0.1");
log.info({ port: env.API_PORT }, "Listening on loopback");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await app.close();
    await pool.end();
  });
