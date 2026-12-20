/**
 * Phase 7 guard: integration tests may only create disposable databases in the dedicated
 * Phase 7 container (loopback port 55491, role atlas_p7), cloned from its migrated fixture.
 * Anything else, including the production pool or another agent's container, is refused.
 */
export function phase7Target(value: string | undefined) {
  const url = new URL(String(value));
  if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:55491" || url.username !== "atlas_p7" || url.search || url.hash || url.pathname !== "/atlas_p7_fixture")
    throw new Error("Use the dedicated Phase 7 test container (see scripts/phase7-test.sh)");
  return url;
}
