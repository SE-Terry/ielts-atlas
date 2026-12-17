import { readFileSync, readdirSync } from "node:fs";
import { getMigrations } from "better-auth/db/migration";
import { pool, auth, db, sql } from "./index";
export async function migrate() {
  const migration = await getMigrations(auth.options);
  await migration.runMigrations();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(18233)`);
    await tx.execute(
      sql`create table if not exists migrations(file text primary key, applied timestamptz default now())`,
    );
    const root = "packages/database/migrations/";
    for (const file of readdirSync(root).sort()) {
      if ((await tx.execute(sql`select 1 from migrations where file=${file}`)).rowCount) continue;
      await tx.execute(sql.raw(readFileSync(root + file, "utf8")));
      await tx.execute(sql`insert into migrations(file) values(${file})`);
    }
  });
}
if (process.argv[1]?.endsWith("/migrate.ts")) await migrate().finally(() => pool.end());
