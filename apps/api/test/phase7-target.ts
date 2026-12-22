/** Clones are allowed only from the Phase 7 fixture or the dedicated resource audit fixture. */
export function phase7Target(value: string | undefined) {
  const url = new URL(String(value));
  if (url.protocol === "postgresql:" && url.host === "127.0.0.1:55472" && url.username === "atlas_test" &&
      url.pathname === "/atlas_test_knowledge_fixture" && !url.search && !url.hash) return url;
  if (url.protocol !== "postgresql:" || url.host !== "127.0.0.1:55491" || url.username !== "atlas_p7" || url.search || url.hash || url.pathname !== "/atlas_p7_fixture")
    throw new Error("Use the dedicated Phase 7 test container (see scripts/phase7-test.sh)");
  return url;
}
