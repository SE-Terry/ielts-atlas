import { z } from "zod";
import { CRITERION_NAMES } from "./rubric";

const plain = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, " ").trim();
const IDS = new Map(Object.entries(CRITERION_NAMES).flatMap(([id, name]) => [id, name].map((s) => [plain(s), id])));
/** Models are asked for the ids, and in some replies Qwen writes the official names instead. Both mean the same criterion. */
export const criterionId = (said: string) => IDS.get(plain(said)) ?? said;
/** The name of a criterion in a model's reply. The JSON schema that the model gets is a plain string, as before. */
export const criterion = z.string().overwrite(criterionId);
