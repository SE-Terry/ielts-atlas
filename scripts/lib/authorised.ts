/**
 * Who may change a database that is not a disposable one. The operator tools refuse every such database unless the
 * owner has written an authorization for exactly this operation: a private file that names the database (also by the
 * identity of its server, so that a restored copy or another host does not match), the release that does the work and
 * every input by its fingerprint. It is valid for at most a day. There is no setting that switches the check off.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { z } from "zod";
import { type Connection, db, rows, sql } from "../../packages/database";

const ISOLATED = /^atlas_(test|e2e|rehearsal)_[a-z0-9_]+$/;
export const OPERATIONS = ["publish-education", "record-expenses", "release-rollback", "release-forward"] as const;
export const authorization = z.strictObject({
  v: z.literal(1),
  operation: z.enum(OPERATIONS),
  database: z.strictObject({ name: z.string().min(1), system: z.string().regex(/^\d+$/), oid: z.number().int().positive() }),
  release: z.string().regex(/^[0-9a-f]{40}$/),
  inputs: z.record(z.string(), z.string()),
  approvedBy: z.string().trim().min(3).max(120),
  approvedAt: z.iso.datetime(),
  expires: z.iso.datetime(),
});
export type Authorization = z.infer<typeof authorization>;

/** The commit this code belongs to: the name of a release directory, or a checkout without changes. */
export function releaseOf(root: string) {
  const real = realpathSync(root);
  if (!existsSync(join(real, ".git"))) {
    if (!/^[0-9a-f]{40}$/.test(basename(real))) throw new Error("This directory is not a release");
    return basename(real);
  }
  const git = (...a: string[]) => execFileSync("git", ["-C", real, ...a], { encoding: "utf8" }).trim();
  if (git("status", "--porcelain", "--untracked-files=no")) throw new Error("This checkout has changes: only a commit can be authorized");
  return git("rev-parse", "HEAD");
}

export async function identity(c: Connection = db): Promise<Authorization["database"]> {
  const [d] = await rows<{ name: string; system: string; oid: number }>(sql`select current_database() name, (select system_identifier::text from pg_control_system()) system, (select oid::int from pg_database where datname = current_database()) oid`, c);
  return d;
}

/** Compares what was authorized with what is about to happen. Every difference is named; none is tolerated. */
export function compare(a: Authorization, now: { operation: string; database: Authorization["database"]; release: string; inputs: Record<string, string>; at: number }) {
  const wrong: string[] = [];
  if (a.operation !== now.operation) wrong.push("operation");
  for (const k of ["name", "system", "oid"] as const) if (a.database[k] !== now.database[k]) wrong.push(`database ${k}`);
  if (a.release !== now.release) wrong.push("release");
  for (const k of new Set([...Object.keys(a.inputs), ...Object.keys(now.inputs)])) if (a.inputs[k] !== now.inputs[k]) wrong.push(k);
  const [from, to] = [Date.parse(a.approvedAt), Date.parse(a.expires)];
  if (!(from <= now.at && now.at < to && to - from <= 86_400_000)) wrong.push("time");
  return wrong;
}

function readPrivately(file: string, root: string) {
  const s = lstatSync(file);
  if (!s.isFile() || s.uid !== process.getuid?.() || s.mode & 0o077) throw new Error("The authorization must be your own regular file with mode 600");
  if (realpathSync(file).startsWith(realpathSync(root) + sep)) throw new Error("Keep the authorization outside the release and outside Git");
  return authorization.parse(JSON.parse(readFileSync(file, "utf8")));
}

export type Grant = { database: Authorization["database"]; release: string; approvedBy: string } | null;
/** Null for a disposable database without an authorization. Throws for every other target that is not authorized exactly. */
export async function authorise(operation: (typeof OPERATIONS)[number], o: { named: string | undefined; file: string | undefined; root: string; inputs: Record<string, string> }): Promise<Grant> {
  const database = await identity();
  if (database.name !== o.named) throw new Error(`Connected to ${database.name}: name that database with --database`);
  if (!o.file) {
    if (ISOLATED.test(database.name)) return null;
    throw new Error(`${database.name} is not a disposable database: ${operation} needs --authorization`);
  }
  const a = readPrivately(o.file, o.root);
  const release = releaseOf(o.root);
  const wrong = compare(a, { operation, database, release, inputs: o.inputs, at: Date.now() });
  if (wrong.length) throw new Error(`Not authorized: ${wrong.join(", ")} ${wrong.length > 1 ? "do" : "does"} not match`);
  return { database, release, approvedBy: a.approvedBy };
}

/** Inside the transaction that writes: nothing else may be connected. An earlier release would serve what it cannot protect. */
export async function assertStopped(tx: Connection) {
  const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from pg_stat_activity where datname = current_database() and backend_type = 'client backend' and pid <> pg_backend_pid()`, tx);
  if (n) throw new Error(`${n} other ${n === 1 ? "connection is" : "connections are"} open. Stop the learner site, the portal and the worker first`);
}

/** The same append-only record the portal writes to. */
export const recordAct = (tx: Connection, a: { action: string; type: string; target: string; by: string; summary: unknown }) =>
  rows(sql`insert into admin_audit(actor, actor_label, action, target_type, target_id, outcome, summary) values(null, ${`operator, approved by ${a.by}`}, ${a.action}, ${a.type}, ${a.target}, 'success', ${JSON.stringify(a.summary)})`, tx);

/** The database's own words, not the text of the query. */
export const reasonOf = (e: unknown) => (e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e));
