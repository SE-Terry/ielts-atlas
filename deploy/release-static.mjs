#!/usr/bin/env node
/**
 * Keeps pages opened before a release working after it. An open tab (or a cached page) still asks
 * for the hashed files of the build it came from; a fresh release directory does not have them.
 *
 *   node deploy/release-static.mjs <new release directory> [releases to keep, default 5]
 *
 * Run once after building and before the web services start. For each web app it records the files
 * this build produced (.next/own-static.json) and copies in the files that the most recent earlier
 * releases produced themselves. Files those releases had carried over are not copied again, so
 * retention stays bounded. Five, because five releases in one day have happened and a tab stays open longer than that. A file with the same name and different content stops the release.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const APPS = ["web", "admin"];
const digest = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const walk = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name))).sort();

/** The files a release's own build produced, excluding anything carried over from earlier ones. */
function own(release, app, record) {
  const next = join(release, "apps", app, ".next");
  const manifest = join(next, "own-static.json");
  if (existsSync(manifest)) return JSON.parse(readFileSync(manifest, "utf8"));
  const files = Object.fromEntries(walk(join(next, "static")).map((f) => [f, digest(join(next, "static", f))]));
  if (record) writeFileSync(manifest, JSON.stringify(files, null, 1));
  return files;
}

export function carryOver(target, keep = 5) {
  const release = realpathSync(target);
  const report = {};
  for (const app of APPS) {
    const built = (r) => join(r, "apps", app, ".next", "BUILD_ID");
    if (!existsSync(built(release))) throw new Error(`${app} is not built in ${release}`);
    const mine = own(release, app, true);
    const earlier = readdirSync(dirname(release))
      .map((name) => join(dirname(release), name))
      .filter((r) => r !== release && existsSync(built(r)))
      .sort((a, b) => statSync(built(b)).mtimeMs - statSync(built(a)).mtimeMs)
      .slice(0, keep);
    let copied = 0;
    for (const from of earlier)
      for (const [file, sha] of Object.entries(own(from, app, false))) {
        const to = join(release, "apps", app, ".next", "static", file);
        if (existsSync(to)) {
          if (digest(to) !== sha) throw new Error(`${app}: ${file} differs from the one in ${from}`);
          continue;
        }
        const source = join(from, "apps", app, ".next", "static", file);
        if (digest(source) !== sha) throw new Error(`${app}: ${file} in ${from} does not match its record`);
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(source, to);
        copied++;
      }
    report[app] = { own: Object.keys(mine).length, copied, from: earlier.length };
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const keep = Number(process.argv[3] ?? 5);
  if (!process.argv[2] || !Number.isInteger(keep) || keep < 0 || keep > 5) throw new Error("Usage: release-static.mjs <release directory> [0-5]");
  console.log(JSON.stringify(carryOver(process.argv[2], keep)));
}
