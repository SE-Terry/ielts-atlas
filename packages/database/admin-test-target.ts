/**
 * Guard for every admin seed, reset and test helper: only the dedicated admin test container
 * (127.0.0.1:55481, user atlas_admin_test, databases atlas_admin_*) is accepted. The production
 * container (55437) and Codex's containers (55461, 55472) are refused by construction.
 */
export function adminTestTarget(value: string | undefined) {
  const url = new URL(String(value));
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    url.host !== "127.0.0.1:55481" ||
    url.username !== "atlas_admin_test" ||
    !/^\/atlas_admin_(dev|test)$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error("Refusing: admin tests run only against the atlas-admin-test container");
  return url;
}
