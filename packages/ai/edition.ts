import type { SQL } from "drizzle-orm";
import { sql } from "../database";

/**
 * The import behind a catalogue version. "Publish revision" (apps/api/src/admin/catalog.ts) copies the catalogue
 * under a new name and records where it came from. What was reviewed against the import, the lesson notes and the
 * descriptions of Task 1 pictures, keeps the import's name and is found through this. Each caller still checks that
 * the question or picture itself is the same in the revision. A new import is its own: nothing carries over to it.
 */
export const importOf = (v: SQL) => sql`coalesce((select o.manifest#>>'{curated,origin}' from versions o where o.v=${v}),${v})`;

/** True for work done on any version of the published import: a revision does not undo what a learner handed in. */
export const onPublishedImport = (v: SQL) => sql`${v} in (select o.v from versions o
  where coalesce(o.manifest#>>'{curated,origin}',o.v)=(select ${importOf(sql`pub.v`)} from publication pub))`;
