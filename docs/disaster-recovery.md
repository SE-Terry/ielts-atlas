# Backup and recovery

Status 2026-12-24: an encrypted copy goes to a Proxmox Backup Server every night. The first one was fetched back the same day; its database was restored beside the live one and every archive opened. **Not done yet:** the same on another computer, with the key from the place where it is kept. A backup counts as independent only when it is on another machine, was written there by `backup-pbs.sh` or `backup-copy.sh`, and was opened and restored from there once.

## What is protected against what

| Loss | Helps | Does not help |
|---|---|---|
| A wrong deletion, a bad release | the nightly set on this computer | |
| One disk of this computer | the set, if it lies on the other disk than its source | a set beside its source |
| The computer, theft, fire, ransomware | a copy on another machine; for fire and theft, one outside the house | anything on this computer, including both its disks |

## The set

`deploy/backup.sh` writes one set each night: the database, the active settings (`~/.config/atlas-release`), units with their drop-ins, the start guard, the study package, recordings, rubric, textbook library, educational data, and the repository with all branches. `manifest-<stamp>.sha256` names every file with its checksum; without a manifest it is not a set. Large groups are written again only when they changed. The header of the script lists everything. More folders are added with `ATLAS_BACKUP_GROUPS`.

The scripts delete nothing. `backup.sh old` lists what no set of the last 14 days needs; removing it is the operator's decision. Without that, a night adds about the size of one database dump.

## The copy in a shared folder

```bash
ATLAS_BACKUP_RECIPIENT=<fingerprint> deploy/backup-copy.sh <mounted folder>              # nightly
ATLAS_BACKUP_RECIPIENT=<fingerprint> deploy/backup-copy.sh <mounted folder> --check-all  # weekly: reads everything back
```

It encrypts each file for a public key, reads it back from the destination, then records it. It only adds. It refuses this computer's own disks, anything of Frigate's, and a key whose private half is on this computer.

**The key.** Make it on another computer (`gpg --quick-generate-key "Atlas backup" rsa4096 encrypt never`). Bring only the public half here. Keep the private half with its passphrase in two places that do not burn together: the password manager and a printed or USB copy elsewhere. **Without the private half the copies are worthless.** Try it once a year by opening a set.

**The destination should keep its own history.** This computer can add but must not be able to erase: read-only snapshots taken by the storage itself (daily 30, weekly 12, monthly 12), and an account for this computer that cannot manage them.

## The copy on a Proxmox Backup Server

```bash
deploy/backup-pbs-setup.sh root@<server> --identity <ssh key> [--server <address for backups>] [--datastore <name>]   # once
deploy/backup-pbs.sh [--check]   # what atlas-backup-pbs.timer runs every night at 04:20
```

The setup gives Atlas a namespace and a login that may add and read, but **not delete**; how long copies are kept is a prune job on the server. It can be repeated: the key stays, the login is made new. Each night sends only what is new, encrypted on this computer, then reads manifest and database back; once a week it reads everything back. `~/.local/state/atlas/last-copy` tells the monitor, which reports a copy older than 54 hours.

**Sync jobs can delete the copies.** A job that fills this datastore from another one with "remove vanished" deletes every namespace that is missing at its source ✓. The setup never takes such a datastore. With several datastores it prefers one that a job mirrors to another disk: the copies are then on both, and open from both ✓. `--datastore` chooses another one. If the copy of the night before is gone, the nightly run says so and counts as failed until somebody has looked and run `backup-pbs.sh --check`.

**The key** is `~/.config/atlas-release/pbs.key`. It must stay here, because every night needs it, **and** be kept somewhere else: the password manager, and a printed copy (`proxmox-backup-client key paperkey <file> --output-format html`). A new key cannot open old copies.

To open a copy on another computer ✓ (rehearsed with made-up data), install `proxmox-backup-client` and use the administrator's login of the server:

```bash
export PBS_REPOSITORY='root@pam@<server>:<datastore>'
proxmox-backup-client snapshot list --ns atlas
proxmox-backup-client restore host/ielts-atlas/<time> set.pxar <folder> --ns atlas --keyfile <pbs.key> --ignore-ownership true
deploy/restore-set.sh <folder> <empty folder>
```

## When the computer is gone

Expected: 2 to 4 hours of work once a Linux computer is ready, plus the download of the language models. At most one day of study is lost (nightly set). Both are estimates; only the parts marked ✓ were measured.

1. **Have:** the private key (`pbs.key` for the backup server), access to the backup, GitHub, Vercel, Tailscale and Google accounts (password manager), a computer with Ubuntu, Docker, Node 24, pnpm, git, gpg.
2. **Open the set** ✓ `deploy/restore-set.sh <backup folder> <empty folder>`; from the backup server first fetch it as shown above (the script is also in the public repository). It checks every file. `config/release.json` says which release was running.
3. **Folders:** put `data`, `library`, `education` and `ai` back at the paths named in `config/settings/.env*`, and the settings to `~/.config/atlas-release` (mode 600). Another user name or path means editing these paths.
4. **Database** ✓ start PostgreSQL 17 with `config/docker-compose.yml` and the password in the settings, then into the empty database:
   `docker exec -i <container> pg_restore -U atlas -d atlas --no-owner --exit-on-error < set/atlas-<stamp>.dump`
5. **Release:** clone `history.git`, check out the commit in `release.json`, `pnpm install --frozen-lockfile`, `pnpm build` into `~/atlas/releases/<commit>`, `deploy/switch.sh seal`, point `~/atlas/current` to it. Copy `config/bin` to `~/atlas/bin` and the units with their drop-ins to `~/.config/systemd/user`.
6. **Start** the API, check `/api/v1/health`, then the sites, then the worker. Sign in on this computer. Compare the number of accounts and of finished assessments with what you expect.
7. **Address:** join the tailnet, set Funnel for :8443 as in [tailnet-access.md](tailnet-access.md), set `ATLAS_ORIGIN` in Vercel if the machine name changed, and `AUTH_BASE_URL` and `ALLOWED_ORIGINS`.
8. **After theft:** new `AUTH_SECRET` (ends every session), database password, front-door secret, Gemini key; remove the old machine from the tailnet.
9. **AI last.** Practice works without it. Models are downloaded again; `config/models` has their settings.

If only the database is damaged: stop the services, restore into a **new** database, compare, then change `DATABASE_URL`. Never restore over the live one.

## Proof

| Check | How often |
|---|---|
| The set matches its manifest | every copy |
| `restore-check.sh` restores the newest set beside the live database | monthly |
| `backup-pbs.sh` reads the whole copy back; `backup-copy.sh --check-all` | weekly |
| Open a set from the destination on another computer, restore the database there, sign in | when it is set up, then twice a year |
