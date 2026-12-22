/** Called before creating any disposable database. Never accept a production pool URL. */
export function testTarget(value: string | undefined) {
  const url = new URL(String(value));
  // The isolated release container: a disposable copy made by scripts/release-tests.sh.
  if (url.protocol === "postgresql:" && url.host === "127.0.0.1:55491" && url.username === "atlas_p7" &&
      /^\/atlas_test_(rel|b10)_(api|ai)$/.test(url.pathname) && !url.search && !url.hash) return url;
  if (url.protocol !== "postgresql:" || !["127.0.0.1:55472", "127.0.0.1:55502"].includes(url.host) ||
      url.username !== "atlas_test" || url.search || url.hash ||
      !["/atlas_e2e_integration", "/atlas_integration_e2e", "/atlas_knowledge_test"].includes(url.pathname)) {
    throw new Error("Use the dedicated Atlas test container");
  }
  return url;
}
