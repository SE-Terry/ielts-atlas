# Backup and recovery

Status 2026-12-23: the scripts here are tested with made-up data. **No copy exists outside the Atlas computer yet.** A backup counts as independent only when it is on another machine, was written there by `backup-copy.sh`, and was opened and restored from there once.

## What is protected against what

| Loss | Helps | Does not help |
|---|---|---|
| A wrong deletion, a bad release | the nightly set on this computer | |
| One disk of this computer | the set, if it lies on the other disk than its source | a set beside its source |
| The computer, theft, fire, ransomware | a copy on another machine; for fire and theft, one outside the house | anything on this computer, including both its disks |

## The set

`deploy/backup.sh` writes one set each night: the database, the active settings (`~/.config/atlas-release`), units with their drop-ins, the start guard, the study package, recordings, rubric, textbook library, educational data, and the repository with all branches. `manifest-<stamp>.sha256` names every file with its checksum; without a manifest it is not a set. Large groups are written again only when they changed. The header of the script lists everything. More folders are added with `ATLAS_BACKUP_GROUPS`.

The scripts delete nothing. `backup.sh old` lists what no set of the last 14 days needs; removing it is the operator's decision. Without that, a night adds about the size of one database dump.

## The copy

```bash
ATLAS_BACKUP_RECIPIENT=<fingerprint> deploy/backup-copy.sh <mounted folder>              # nightly
ATLAS_BACKUP_RECIPIENT=<fingerprint> deploy/backup-copy.sh <mounted folder> --check-all  # weekly: reads everything back
```

It encrypts each file for a public key, reads it back from the destination, then records it. It only adds. It refuses this computer's own disks, anything of Frigate's, and a key whose private half is on this computer.

**The key.** Make it on another computer (`gpg --quick-generate-key "Atlas backup" rsa4096 encrypt never`). Bring only the public half here. Keep the private half with its passphrase in two places that do not burn together: the password manager and a printed or USB copy elsewhere. **Without the private half the copies are worthless.** Try it once a year by opening a set.

**The destination should keep its own history.** This computer can add but must not be able to erase: read-only snapshots taken by the storage itself (daily 30, weekly 12, monthly 12), and an account for this computer that cannot manage them.

## When the computer is gone

Expected: 2 to 4 hours of work once a Linux computer is ready, plus the download of the language models. At most one day of study is lost (nightly set). Both are estimates; only the parts marked ✓ were measured.

1. **Have:** the private key, access to the backup, GitHub, Vercel, Tailscale and Google accounts (password manager), a computer with Ubuntu, Docker, Node 24, pnpm, git, gpg.
2. **Open the set** ✓ `deploy/restore-set.sh <backup folder> <empty folder>` (the script is also in the public repository). It checks every file. `config/release.json` says which release was running.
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
| `backup-copy.sh --check-all` | weekly |
| Open a set from the destination on another computer, restore the database there, sign in | when it is set up, then twice a year |
