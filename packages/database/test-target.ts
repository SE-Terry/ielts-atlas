/** Called before creating any disposable database. Never accept a production pool URL. */
export function testTarget(value: string | undefined) {
  const url = new URL(String(value));
  if (url.protocol !== "postgresql:" || !["127.0.0.1:55472", "127.0.0.1:55502"].includes(url.host) ||
      url.username !== "atlas_test" || url.search || url.hash ||
      !["/atlas_e2e_integration", "/atlas_integration_e2e", "/atlas_knowledge_test"].includes(url.pathname)) {
    throw new Error("Use the dedicated Atlas test container");
  }
  return url;
}
