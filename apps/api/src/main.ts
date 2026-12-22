import { env, pool, log } from "../../../packages/database";
import { application } from "./app";
import { startExamTimer } from "./exams/results";
const app = await application();
await app.listen(env.API_PORT, "127.0.0.1");
log.info({ port: env.API_PORT }, "Listening on loopback");
const stopExams = startExamTimer();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    stopExams();
    await app.close();
    await pool.end();
  });
