// One real dual assessment of the sample essay through the actual worker (isolated database).
// Usage: DATABASE_URL=<.../atlas_e2e or .../atlas_migcheck> node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-real-assessment.ts <label> [mode=dual]
import { pool } from "../packages/database";
import { runAssessment } from "./lib/real-run";

const [label = "real", mode = "dual"] = process.argv.slice(2);
const essay = `Some people believe that governments should spend money on public transport rather than building new roads. In my opinion, investing in public transport is the better choice, although roads remain necessary in some areas.

Firstly, public transport can carry far more people than private cars. A single train can move hundreds of commuters, which reduces traffic jams in big cities. For example, after Hanoi opened its first metro line, many office workers stopped driving to work. Moreover, buses and trains produce less pollution per passenger, so cities that invest in them often have cleaner air.

On the other hand, there are places where new roads are essential. Rural areas often has few passengers, so a bus service would be expensive and rarely used. In addition, goods are usually delivered by lorries, and without good roads the economy could suffer. Therefore governments cannot stop building roads completely.

However, I think the advantages of public transport outweight these problems. Roads quickly fill with new cars, so building more of them only solves congestion for a short time. Public transport also helps people who cannot drive, such as elderly people and students, to travel independently.

In conclusion, while roads are still needed for rural communities and trade, governments should spend most of their transport budget on public transport because it reduces congestion and pollution and serves more citizens.`;
const question = "Some people think governments should spend money on public transport rather than on building new roads. To what extent do you agree or disagree?";
const record = await runAssessment({ label, mode: mode as "dual" | "local" | "cloud", question, essay, module: "Academic", task: 2 });
console.log(JSON.stringify(record, null, 1));
await pool.end();
process.exit(0);
