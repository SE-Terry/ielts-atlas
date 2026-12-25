import { empty, wordLookUp, wordQuery, wordSettings, wordTranslation } from "../../../../packages/contracts";
import { refuseDuringExam, sitting } from "../companion/guard";
import { route } from "../routes";
import { type Found, findEntry, findText } from "./look-up";
import { savedVietnamese, setVietnamese, translateWord, wantsVietnamese } from "./translate";

const find = (v: string, q: { text?: string; entry?: string }): Promise<Found | null> => (q.entry === undefined ? findText(v, q.text ?? "") : findEntry(v, q.entry));
const nothing = { word: null, meanings: [], entry: null, vietnamese: { state: "unavailable", text: null } };

// POST, so that what a learner selected is in no address and no log.
route("POST", "words/look-up", empty, wordQuery, wordLookUp, async ({ owner, v, q }) => {
  if (await sitting(owner)) return { state: "paused", ...nothing };
  const found = await find(v, q);
  if (!found) return { state: "unknown", ...nothing };
  const { send, ...rest } = found;
  return { state: "found", ...rest, vietnamese: await savedVietnamese(owner, send) };
});
route("POST", "words/translate", empty, wordQuery, wordTranslation, async ({ owner, v, q }) => {
  await refuseDuringExam(owner, "Word look-up");
  const found = await find(v, q);
  return found ? translateWord(owner, found.send) : { state: "unknown", text: null };
});
route("GET", "words/settings", empty, empty, wordSettings, async ({ owner }) => ({ vietnamese: await wantsVietnamese(owner) }));
route("PUT", "words/settings", empty, wordSettings, wordSettings, async ({ owner, q }) => {
  await setVietnamese(owner, q.vietnamese);
  return q;
});
