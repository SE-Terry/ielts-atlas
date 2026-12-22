/**
 * Phase 10A guard: companion tests may only clone the published catalogue without accounts, in the
 * isolated loopback container (port 55491). Anything else, including production, is refused.
 */
export function phase10Target(value: string | undefined) {
  const url = new URL(String(value));
  if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:55491" || url.username !== "atlas_p7" || url.search || url.hash || url.pathname !== "/atlas_p9_catalogue")
    throw new Error("Use the catalogue template (see scripts/phase10a-test.sh)");
  return url;
}
