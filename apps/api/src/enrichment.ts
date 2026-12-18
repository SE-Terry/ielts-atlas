import { z } from "zod";
import * as c from "../../../packages/contracts";
import { rows, sql } from "../../../packages/database";
import { aiAccess } from "../../../packages/ai";
import { config } from "./assessments";
import { route } from "./routes";

/** Latest AI enrichment of a vocabulary entry (never a rejected one); null when there is none. */
route("GET", "vocabulary/:id/enrichment", z.object({ id: c.id }), c.empty, c.vocabularyEnrichment.nullable(), async ({ owner, p }) => {
  // AI study notes are part of the beta: learners outside it see the dictionary entry only.
  if (!aiAccess(config, owner).enrichment) return null;
  const [e] = await rows<z.infer<typeof c.vocabularyEnrichment>>(sql`
    select entry, version, status, chosen_sense "chosenSense", confidence::float8 confidence, payload, provider, model, created::text
    from vocabulary_enrichments where entry = ${p.id} and status <> 'rejected' order by version desc limit 1`);
  return e ?? null;
});
