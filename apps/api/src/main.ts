import { env, pool, log } from "../../../packages/database";
import { application } from "./app";
import { startExamTimer } from "./exams/results";
const app = await application();
const server = await app.listen(env.API_PORT, "127.0.0.1");
// The site keeps connections for five seconds. If this side closed them first, a request sent at that moment would fail.
server.keepAliveTimeout = 65_000;
log.info({ port: env.API_PORT }, "Listening on loopback");
const stopExams = startExamTimer();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    stopExams();
    await app.close();
    await pool.end();
  });
