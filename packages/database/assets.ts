import { readFileSync, realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { env } from "./index";
export const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
export function checkedAsset(id: string, path: string) {
  const root = realpathSync(env.ASSET_ROOT);
  const file = realpathSync(resolve(root, path));
  if (!file.startsWith(root + sep) || !path.startsWith(`${id.slice(0, 2)}/${id}.`))
    throw Error("Asset outside storage");
  const data = readFileSync(file);
  if (hash(data) !== id) throw Error("Asset checksum mismatch");
  return { file, data };
}
