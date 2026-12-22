/**
 * Phase 8 guard: exam tests may only clone the Phase 8 fixture in the isolated loopback container
 * (port 55491). Anything else, including production, is refused.
 */
export function phase8Target(value: string | undefined) {
  const url = new URL(String(value));
  if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:55491" || url.username !== "atlas_p7" || url.search || url.hash || url.pathname !== "/atlas_p8_fixture")
    throw new Error("Use the Phase 8 fixture database (see scripts/phase8-test.sh)");
  return url;
}
