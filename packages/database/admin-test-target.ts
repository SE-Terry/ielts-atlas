/** Only dedicated admin and unified test instances. Never the production listener. */
export function adminTestTarget(value: string | undefined) {
  const url = new URL(String(value));
  // The isolated release container: a disposable copy made by scripts/release-tests.sh.
  if (url.protocol === "postgresql:" && url.host === "127.0.0.1:55491" && url.username === "atlas_p7" &&
      ["/atlas_test_rel_admin", "/atlas_test_b10_admin"].includes(url.pathname) && !url.search && !url.hash) return url;
  if (
    url.protocol === "postgresql:" &&
    url.host === "127.0.0.1:55472" &&
    url.username === "atlas_test" &&
    /^\/atlas_(6e_(test|dev)|test_knowledge_admin)$/.test(url.pathname) &&
    !url.search &&
    !url.hash
  )
    return url;
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    url.host !== "127.0.0.1:55481" ||
    url.username !== "atlas_admin_test" ||
    !/^\/atlas_admin_(dev|test)$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error("Refusing: admin tests run only against dedicated test instances");
  return url;
}
