import { createReadStream, readFileSync, realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { env } from "./index";
export const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
function located(id: string, path: string) {
  const textbook = path.startsWith("textbooks/");
  const base = textbook ? process.env.TEXTBOOK_ROOT : env.ASSET_ROOT;
  if (!base) throw Error("Asset storage unavailable");
  const root = realpathSync(base);
  if (textbook) path = path.slice("textbooks/".length);
  const file = realpathSync(resolve(root, textbook ? "attachments" : ".", path));
  if (!file.startsWith(root + sep) || !path.startsWith(`${id.slice(0, 2)}/${id}.`))
    throw Error("Asset outside storage");
  return file;
}
export function checkedAsset(id: string, path: string) {
  const file = located(id, path);
  const data = readFileSync(file);
  if (hash(data) !== id) throw Error("Asset checksum mismatch");
  return { file, data };
}
/** The same check for a file that another program reads: piece by piece, so that a large book does not hold up every other request. */
export async function checkedFile(id: string, path: string) {
  const file = located(id, path);
  const sum = createHash("sha256");
  for await (const piece of createReadStream(file, { highWaterMark: 1 << 20 })) sum.update(piece);
  if (sum.digest("hex") !== id) throw Error("Asset checksum mismatch");
  return file;
}
