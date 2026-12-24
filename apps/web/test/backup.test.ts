/** The backup tools with made-up files, a made-up key and a stand-in for the database container. Nothing real is read. */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const deploy = resolve(import.meta.dirname, "../../../deploy");
type Env = Record<string, string>;
const SECRET = "made-up-secret-value";
let root: string, key: string, env: Env;
const at = (...p: string[]) => join(root, ...p);
const put = (file: string, text: string) => { mkdirSync(join(at(file), ".."), { recursive: true }); writeFileSync(at(file), text); };
const run = (script: string, args: string[] = [], more: Env = {}) => {
  const r = spawnSync("bash", [join(deploy, script), ...args], { encoding: "utf8", env: { ...env, ...more } as unknown as NodeJS.ProcessEnv });
  return { code: r.status, out: r.stdout, why: r.stderr };
};
const sets = () => readdirSync(at("backup")).filter((f) => f.startsWith("manifest-")).sort();
const pause = () => execFileSync("sleep", ["1.05"]); // the stamp of a set counts seconds

describe("backup set", { timeout: 30_000 }, () => {
  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "atlas-bk-")));
    for (const d of ["bin", "gnupg", "releases/abc", "backup", "far"]) mkdirSync(at(d), { recursive: true });
    chmodSync(at("gnupg"), 0o700);
    // The container: a dump is text, and its list of contents is that text.
    writeFileSync(at("bin/docker"), `#!/bin/bash\nshift 3\ncase "$1" in\n pg_dump) [ -z "$FAKE_DB_DOWN" ] || exit 1; echo "1; TABLE DATA public user atlas"; echo "2; TABLE DATA public migrations atlas"; [ -n "$FAKE_SHORT" ] || echo "3; end";;\n pg_restore) cat;;\n psql) echo 20;;\nesac\n`, { mode: 0o755 });
    writeFileSync(at("bin/tailscale"), "#!/bin/sh\necho '{\"routes\":1}'\n", { mode: 0o755 });
    put("config/.env", `AUTH_SECRET=${SECRET}\nDATASET_ROOT=${at("repo/data")}\nTEXTBOOK_ROOT=${at("store/library")}\nEDUCATION_PACKAGE_ROOT=${at("store/education/v1")}\n`);
    put("config/.env.ai", `AI_STORAGE_PATH=${at("store")}\n`);
    put("units/atlas-api.service", "[Service]\n"); put("units/atlas-api.service.d/70-privacy-gate.conf", "[Service]\n"); put("units/other.service", "not ours\n");
    put("atlas/bin/privacy-gate.mjs", "// gate\n"); symlinkSync(at("releases/abc"), at("atlas/current"));
    put("repo/data/a.json", "{}"); put("repo/Legacy MsG/b c.txt", "legacy"); put("repo/reports/r.md", "private report"); put("repo/docker-compose.yml", "services: {}\n");
    put("store/library/objects/x.pdf", "a textbook"); put("store/education/v1/m.json", "{}"); put("store/education/offsets.json", "{}"); put("store/recordings/r.webm", "a voice");
    env = { PATH: `${at("bin")}:${process.env.PATH}`, HOME: root, GNUPGHOME: at("gnupg"), ATLAS_CONFIG_DIR: at("config"), ATLAS_HOME: at("atlas"), ATLAS_UNITS: at("units"), ATLAS_REPOSITORY: at("repo"),
      ATLAS_BACKUP_DIR: at("backup"), ATLAS_STATE_DIR: at("state"), LLAMA_SWAP_CONFIG: at("none"), GIT_AUTHOR_NAME: "x", GIT_AUTHOR_EMAIL: "x@example.test", GIT_COMMITTER_NAME: "x", GIT_COMMITTER_EMAIL: "x@example.test" };
    const git = (...a: string[]) => execFileSync("git", ["-C", at("repo"), ...a], { env: env as unknown as NodeJS.ProcessEnv, stdio: "pipe" });
    git("init", "-q", "-b", "main"); git("add", "docker-compose.yml"); git("commit", "-qm", "one"); git("branch", "never-pushed");
    execFileSync("gpg", ["--batch", "--passphrase", "", "--quick-generate-key", "Synthetic <s@example.test>", "rsa2048", "encrypt", "never"], { env: env as unknown as NodeJS.ProcessEnv, stdio: "pipe" });
    key = /^fpr:+([0-9A-F]{40}):/m.exec(execFileSync("gpg", ["--batch", "--with-colons", "--list-keys"], { env: env as unknown as NodeJS.ProcessEnv, encoding: "utf8" }))?.[1] ?? "";
  }, 60_000);
  afterAll(() => {
    spawnSync("gpgconf", ["--kill", "all"], { env: env as unknown as NodeJS.ProcessEnv });
    rmSync(root, { recursive: true, force: true });
  });

  it("holds the active settings, drop-ins, guard, package, library and unpushed branches", () => {
    const r = run("backup.sh");
    expect(r.why).toBe("");
    expect(r.out).toMatch(/complete: 7 files/);
    expect(r.out).not.toContain(SECRET);
    const names = readFileSync(at("backup", sets()[0]), "utf8").trim().split("\n").map((l) => l.slice(66).split("-")[0]);
    expect(names).toEqual(["atlas", "config", "data", "ai", "education", "library", "history"]);
    const config = execFileSync("tar", ["-tzf", at("backup", readdirSync(at("backup")).find((f) => f.startsWith("config-")) ?? "")], { encoding: "utf8" });
    for (const f of ["settings/.env", "settings/.env.ai", "systemd/atlas-api.service.d/70-privacy-gate.conf", "bin/privacy-gate.mjs", "release.json", "tailscale-serve.json", "reports/r.md"]) expect(config).toContain(f);
    expect(config).not.toContain("other.service");
    expect(readdirSync(at("backup")).filter((f) => !f.startsWith("."))).toHaveLength(8);
  });

  it("writes a large group again only when something in it changed", () => {
    pause();
    expect(run("backup.sh").out).toContain("data:unchanged ai:unchanged education:unchanged library:unchanged history:unchanged");
    appendFileSync(at("store/recordings/r.webm"), "!"); pause();
    expect(run("backup.sh").out).toContain("data:unchanged ai:written education:unchanged library:unchanged history:unchanged");
  });

  it("leaves no manifest when the database, a folder or the settings are missing", () => {
    const before = sets(); pause();
    expect(run("backup.sh", [], { FAKE_DB_DOWN: "1" })).toMatchObject({ code: 1, why: expect.stringContaining("BACKUP FAILED") });
    const env0 = readFileSync(at("config/.env"), "utf8");
    writeFileSync(at("config/.env"), env0.replace("store/library", "store/gone"));
    expect(run("backup.sh")).toMatchObject({ code: 1, why: expect.stringContaining("not there") });
    writeFileSync(at("config/.env"), env0);
    expect(run("backup.sh", [], { ATLAS_CONFIG_DIR: at("nowhere") }).why).toContain("no active settings");
    expect(sets()).toEqual(before);
  });

  it("copies only additions, encrypted, and restores the newest set exactly", () => {
    const copy = (...more: string[]) => run("backup-copy.sh", [at("far"), ...more], { ATLAS_BACKUP_RECIPIENT: key, ATLAS_COPY_REHEARSAL: "1" });
    const first = copy();
    expect(first.why).toBe("");
    expect(first.out).toMatch(/8 new, 0 already there; REHEARSAL/);
    expect(existsSync(at("state/last-copy"))).toBe(false); // a rehearsal does not count as a copy
    expect(copy("--check-all").out).toMatch(/every file .* matches[\s\S]*0 new, 8 already there/);
    pause(); run("backup.sh");
    expect(copy().out).toMatch(/3 new, 5 already there/); // database, settings, manifest
    for (const f of readdirSync(at("far")).filter((f) => f.endsWith(".gpg"))) expect(readFileSync(at("far", f)).includes(SECRET)).toBe(false);

    const back = run("restore-set.sh", [at("far"), at("opened")]);
    expect(back.why).toBe("");
    expect(readFileSync(at("opened/config/settings/.env"), "utf8")).toBe(readFileSync(at("config/.env"), "utf8"));
    expect(readFileSync(at("opened/data/Legacy MsG/b c.txt"), "utf8")).toBe("legacy");
    expect(readFileSync(at("opened/library/library/objects/x.pdf"), "utf8")).toBe("a textbook");
    expect(readFileSync(at("opened/ai/recordings/r.webm"), "utf8")).toBe("a voice!");
    expect(execFileSync("git", ["-C", at("opened/history.git"), "branch", "--format=%(refname:short)"], { encoding: "utf8" })).toContain("never-pushed");
    expect(run("restore-set.sh", [at("far"), at("opened")]).why).toContain("not empty");
  });

  it("notices damage at both ends", () => {
    const damaged = readdirSync(at("far")).find((f) => f.startsWith("library-")) ?? "";
    appendFileSync(at("far", damaged), "x");
    expect(run("backup-copy.sh", [at("far"), "--check-all"], { ATLAS_BACKUP_RECIPIENT: key, ATLAS_COPY_REHEARSAL: "1" })).toMatchObject({ code: 1, why: expect.stringContaining("DAMAGED") });
    appendFileSync(at("backup", readdirSync(at("backup")).find((f) => f.startsWith("library-")) ?? ""), "x");
    expect(run("backup-copy.sh", [at("far")], { ATLAS_BACKUP_RECIPIENT: key, ATLAS_COPY_REHEARSAL: "1" }).why).toContain("does not match its manifest");
    expect(run("restore-set.sh", [at("backup"), at("opened2")])).toMatchObject({ code: 1 });
  });

  it("refuses a disk of this computer, Frigate's storage, a private key kept here and a short key id", () => {
    const why = (dir: string, more: Env) => run("backup-copy.sh", [dir], more).why;
    expect(why(at("far"), { ATLAS_BACKUP_RECIPIENT: key })).toContain("private key is on this computer");
    mkdirSync(at("Frigate-media"));
    expect(why(at("Frigate-media"), { ATLAS_BACKUP_RECIPIENT: key, ATLAS_COPY_REHEARSAL: "1" })).toContain("belongs to Frigate");
    expect(why(at("far"), { ATLAS_BACKUP_RECIPIENT: key.slice(-16) })).toContain("40 characters");
    execFileSync("gpg", ["--batch", "--yes", "--delete-secret-keys", key], { env: env as unknown as NodeJS.ProcessEnv, stdio: "pipe" });
    expect(why(at("far"), { ATLAS_BACKUP_RECIPIENT: key })).toContain("on a disk of this computer");
  });

  it("lists what may go and deletes nothing", () => {
    const old = new Date(Date.now() - 30 * 86_400_000), [first] = sets();
    const dump = `atlas-${first.slice(9, -7)}.dump`;
    for (const f of [first, dump]) utimesSync(at("backup", f), old, old);
    const before = readdirSync(at("backup"));
    const { out } = run("backup.sh", ["old"]);
    expect(out.trim().split("\n").map((l) => l.split("\t")[0]).sort()).toEqual([dump, first].sort());
    expect(readdirSync(at("backup"))).toEqual(before);
    for (const f of sets()) utimesSync(at("backup", f), old, old);
    expect(run("backup.sh", ["old"])).toMatchObject({ code: 1, why: expect.stringContaining("nothing may go") });
  });
});

/** The commands and permissions of a real server were rehearsed by hand with the official packages; this keeps the script's own rules. */
describe("copy on a Proxmox Backup Server", { timeout: 30_000 }, () => {
  const TOKEN = "made-up-token-value", stamp = "2026-01-02_033000", dump = `atlas-${stamp}.dump`, library = "library-0123456789abcdef.tar";
  const server = () => readdirSync(at("server"));
  const send = (args: string[] = [], more: Env = {}) => run("backup-pbs.sh", args, more);
  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "atlas-pbs-")));
    for (const d of ["bin", "server", "state"]) mkdirSync(at(d));
    put(`backup/${dump}`, "a database"); put(`backup/${library}`, "a textbook");
    execFileSync("bash", ["-c", `sha256sum ${dump} ${library} > manifest-${stamp}.sha256`], { cwd: at("backup") });
    put("config/pbs.key", "a key");
    writeFileSync(at("config/.env.pbs"), `PBS_REPOSITORY='atlas@pbs!nightly@server:store'\nPBS_PASSWORD='${TOKEN}'\nPBS_FINGERPRINT='aa'\nATLAS_PBS_KEY='${at("config/pbs.key")}'\n`, { mode: 0o600 });
    // The server: one folder for each time.
    writeFileSync(at("bin/proxmox-backup-client"), `#!/bin/bash
[ -z "$FAKE_DOWN" ] || { echo "error trying to connect" >&2; exit 255; }
case "$1 $2" in
 "snapshot list") [ -d ${at("server")} ] || { echo "Error: ENOENT: No such file or directory" >&2; exit 255; }; printf '['; c=; for t in $(ls ${at("server")}); do printf '%s{"backup-id":"ielts-atlas","backup-time":%s,"files":[{"filename":"set.pxar.didx"}]}' "$c" $t; c=,; done; echo ']';;
 backup*) [[ "$*" == *"--crypt-mode encrypt"* && "$*" == *"--keyfile"* ]] || exit 9; from=\${2#set.pxar:}; t=$(sed 's/.*--backup-time \\([0-9]*\\).*/\\1/' <<<"$*"); cp -r "$from" ${at("server")}/$t; echo "set.pxar: had to backup 1 KiB of 2 KiB (compressed 1 KiB) in 0.01 s";;
 restore*) t=$(date -d "\${2##*/}" +%s) to=$4; if [[ "$*" == *--pattern* ]]; then shift 4; while [ $# -gt 0 ]; do [ "$1" != --pattern ] || cp "${at("server")}/$t/$2" "$to/"; shift; done; else cp ${at("server")}/$t/* "$to/"; fi;;
esac
`, { mode: 0o755 });
    env = { PATH: `${at("bin")}:${process.env.PATH}`, HOME: root, ATLAS_CONFIG_DIR: at("config"), ATLAS_BACKUP_DIR: at("backup"), ATLAS_STATE_DIR: at("state") };
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("sends a set once, encrypted, reads it back and shows no secret", () => {
    const first = send();
    expect(first.why).toBe("");
    expect(first.out).toMatch(/2026-01-02_033000 is on the backup server \(1 KiB of 2 KiB sent\); everything read back/);
    expect(readdirSync(at("server", server()[0])).sort()).toEqual([dump, library, `manifest-${stamp}.sha256`]);
    expect(readFileSync(at("state/last-copy"), "utf8")).toContain(stamp);
    mkdirSync(at("backup/.pbs.killed")); // a run that was killed
    const second = send();
    expect(second.out).toMatch(/was there already\); manifest and database read back/);
    expect(server()).toHaveLength(1);
    expect(readdirSync(at("backup")).filter((f) => f.startsWith(".pbs."))).toEqual([".pbs.lock"]);
    expect(first.out + second.out).not.toContain(TOKEN);
  });

  it("notices when copies disappear from the server, and stays loud until somebody has looked", () => {
    const next = "2026-01-03_033000", last = () => readFileSync(at("state/last-copy"), "utf8");
    rmSync(at("server", server()[0]), { recursive: true });
    put(`backup/atlas-${next}.dump`, "a database, one day later");
    execFileSync("bash", ["-c", `sha256sum atlas-${next}.dump ${library} > manifest-${next}.sha256`], { cwd: at("backup") });
    for (const night of [1, 2]) expect(send(), `night ${night}`).toMatchObject({ code: 1, why: expect.stringContaining(`${stamp} is GONE`) });
    expect(server()).toHaveLength(1); // the new set was sent all the same
    expect(last()).toContain(stamp);
    expect(send(["--check"])).toMatchObject({ code: 0, why: "" });
    expect(last()).toContain(next);
    expect(send().code).toBe(0);
    execFileSync("mv", [at("server"), at("elsewhere")]);
    expect(send()).toMatchObject({ code: 1, why: expect.stringContaining("the place of Atlas on the server is GONE") });
    execFileSync("mv", [at("elsewhere"), at("server")]);
  });

  it("counts nothing as a copy that did not arrive or cannot be opened", () => {
    rmSync(at("state/last-copy"));
    expect(send([], { FAKE_DOWN: "1" })).toMatchObject({ code: 1, why: expect.stringContaining("Nothing was sent") });
    writeFileSync(at("server", server()[0], library), "damaged");
    expect(send(["--check"])).toMatchObject({ code: 1, why: expect.stringContaining("DAMAGED") });
    appendFileSync(at("backup", library), "x");
    expect(send().why).toContain("does not match its manifest");
    writeFileSync(at("backup", library), "a textbook");
    execFileSync("mv", [at("config/pbs.key"), at("away")]);
    expect(send().why).toContain("a new key cannot open the old copies");
    execFileSync("mv", [at("away"), at("config/pbs.key")]);
    chmodSync(at("config/.env.pbs"), 0o644);
    expect(send().why).toContain("readable by its owner only");
    rmSync(at("config/.env.pbs"));
    expect(send().why).toContain("not set up yet");
    expect(existsSync(at("state/last-copy"))).toBe(false);
  });
});

/** The setup asks the server which jobs it has. Here a server that only answers questions; the real commands were rehearsed. */
describe("the datastore for that copy", { timeout: 30_000 }, () => {
  const mirror = { id: "s-1", store: "large", "remote-store": "small", "remove-vanished": true, schedule: "05:00" };
  const setup = (jobs: object[], ...args: string[]) => {
    writeFileSync(at("sync-job"), JSON.stringify(jobs, null, 2));
    rmSync(at("made"), { force: true });
    return run("backup-pbs-setup.sh", ["root@server", ...args]).why;
  };
  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "atlas-pbs-setup-")));
    for (const d of ["bin", "config", "small/.chunks", "large/.chunks"]) mkdirSync(at(d), { recursive: true });
    writeFileSync(at("datastore"), JSON.stringify(["large", "small"].map((name) => ({ name, path: at(name), comment: "a disk" })), null, 2));
    writeFileSync(at("prune-job"), JSON.stringify([{ id: "p-1", store: "small", "keep-daily": 7, "keep-weekly": 4 }]));
    const fake = (name: string, body: string) => writeFileSync(at("bin", name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    fake("ssh", 'exec bash -c "${@: -1}"');
    fake("proxmox-backup-manager", `[ "$2" = list ] && [ -f "${root}/$1" ] && exec cat "${root}/$1"; echo "$*" >> ${root}/made; exit 1`);
    fake("proxmox-backup-debug", `[ "$2" = get ] || echo "$*" >> ${root}/made; exit 1`);
    fake("proxmox-backup-client", "exit 1");
    fake("df", 'echo Avail; case "$*" in *large*) echo 900;; *) echo 100;; esac');
    env = { PATH: `${at("bin")}:${process.env.PATH}`, HOME: root, ATLAS_CONFIG_DIR: at("config") };
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it.each([
    ["no jobs: the one with the most room", [], "large"],
    ["the one that is mirrored, not the mirror", [mirror], "small"],
    ["also when the mirror removes nothing", [{ ...mirror, "remove-vanished": false }], "small"],
    ["the other way round", [{ ...mirror, store: "small", "remote-store": "large" }], "large"],
    ["a mirror of the top level only does no harm", [{ ...mirror, "max-depth": 0 }], "large"],
    ["a job that is switched off does no harm", [{ ...mirror, disable: true }], "large"],
    ["a job that sends to another server does no harm", [{ ...mirror, remote: "far", "sync-direction": "push" }], "large"],
  ])("%s", (_, jobs, best) => {
    expect(setup(jobs)).toContain(`datastore ${best}, `);
  });

  it("changes nothing on the server when no datastore is safe, or an unsafe one is asked for", () => {
    const both = [mirror, { ...mirror, id: "s-2", remote: "far", "remote-store": "x", store: "small" }];
    expect(setup(both)).toContain("None of the datastores is safe");
    expect(existsSync(at("made"))).toBe(false);
    expect(setup([mirror], "--datastore", "large")).toContain('The sync job "s-1" fills the datastore large');
    expect(existsSync(at("made"))).toBe(false);
    expect(setup([mirror])).toMatch(/also copies it to large[\s\S]*it keeps daily 7, weekly 4/);
    expect(existsSync(at("made"))).toBe(true);
    expect(existsSync(at("config/.env.pbs"))).toBe(false);
  });
});
