# Running Atlas

## Changing the release

| From → to | Tool |
|---|---|
| Between releases of Phase 10 or later, forward or back, with the same migrations or with new ones marked `-- both ways:` | `deploy/switch.sh <release>` |
| Back to a release from before Phase 10 | `deploy/rollback.sh <release> <authorization>` |
| With any other new migration | the release plan of that release |

After building: `deploy/switch.sh seal <release>` carries over the static files of the last five builds and records what was built. `switch.sh` refuses a release that is incomplete, changed since it was sealed, has other migrations it cannot run, or while an assessment or answer is being worked on. It reads the new release into memory and copies the database while the site still runs, switches, waits until all four addresses answer (at most 90 s each), and otherwise puts the release before back.

**A new migration.** If the release before also works with the changed database, say so in its first line (`-- both ways: why`). `switch.sh` then runs it after the copy of the database, while the site is up, and it stays there on the way back. Run `switch.sh` from the release that brings the migration: an earlier one does not know the rule and refuses.

**The first switch away from a release built before 1.0.** Those have no `deploy/switch.sh` and no record of what was built. Run both commands from the new release: `deploy/switch.sh seal ~/atlas/current/` once (it adds `release.sha256` and the static files of earlier builds to that folder, nothing else), then `deploy/switch.sh <new release>`. Without the first there is no way back by `switch.sh`. Run `deploy/backup.sh` afterwards: the monitor counts only sets with a manifest, which older releases did not write.

**After a power cut or `kill -9` in the middle of a switch** nothing puts the release before back by itself. The link is replaced in one step, so it always names one complete release, but services may be stopped:

```bash
readlink -f ~/atlas/current          # which release is it?
systemctl --user start atlas-api atlas-admin-api && systemctl --user start atlas-web atlas-admin-web && systemctl --user start atlas-assessment-worker
curl -fsS http://127.0.0.1:3100/api/v1/health
```

If that release does not answer, stop the five services, point the link to the other one (`ln -sfn <release> ~/atlas/current.new && mv -T ~/atlas/current.new ~/atlas/current`; only between releases from Phase 10 on) and start them again. `switch.sh` itself refuses to run while the site does not answer.

`rollback.sh` is for releases that do not know which conversations must stay on this server. It takes the private study notes out and closes private conversations first; the start guard (`~/atlas/bin/privacy-gate.mjs`) refuses such a release until that has succeeded. It checks everything it can, the authorization included, before stopping anything, and refuses a target from Phase 10 on: with those the privacy step would leave no release able to start. **Never go round the guard by removing its drop-in.**

## Monitor

`deploy/monitor.mjs` looks every five minutes (`atlas-monitor.timer`): services, local and public address, database, open and stuck work, spending, disks, memory, age of the backup and of its copy, locked accounts. Read-only; it starts no model and stores no names or texts.

```bash
cp deploy/systemd/atlas-monitor.* ~/.config/systemd/user/ && systemctl --user daemon-reload && systemctl --user enable --now atlas-monitor.timer
journalctl --user -u atlas-monitor -p warning --since today     # what began
cd ~/atlas/current && node --env-file=$HOME/.config/atlas-release/.env --env-file=$HOME/.config/atlas-release/.env.ai --env-file=$HOME/.config/atlas-release/.env.web deploy/monitor.mjs --print
```

It reports a fault when it begins and when it ends. A single missed answer on the public path is ordinary and is not reported; two looks in a row are.

| It says | Look at |
|---|---|
| the site works here, but neither public address answers | `tailscale funnel status`, internet connection |
| the site and Funnel answer, the Vercel address does not | Vercel status, `ATLAS_ORIGIN` |
| assessment steps held by a worker that no longer answers | `journalctl --user -u atlas-assessment-worker` |
| paid calls open for more than an hour | `ai_usage` rows with status `reserved`: they hold part of the budget |

## Public address

Browser → Vercel → Tailscale Funnel → this computer. Pages and data are never cached (`no-store`), so a new release cannot be mixed with an old cached page. Only the hashed script and style files are cached. What can break is a **tab that was open** while more builds than are carried over were released; it repairs itself when reloaded.

After signing in, the browser loads the next page completely instead of changing inside the app. If a script file does not arrive, the page can still be read and reloaded.

## Sign-in

The password goes only in the body of a POST. The button works once the script of the page has loaded; an address with `password` or `email` in it is cleaned by a redirect before a page is made.

Three limits: 10 attempts in 5 minutes per visitor address, 10 a minute in the sign-in service, and 5 wrong passwords in 15 minutes lock that account for 15 minutes from everywhere. The third decides how many passwords can be tried: about 480 a day for one account, whatever the first two say. Restarting `atlas-api` clears all three.

If a password may have been seen: set a new one in the portal, which also ends that person's sessions; `AUTH_SECRET` ends everybody's.

## Check on real devices

The automatic tests use a computer that imitates a phone. These need a person, once per device, and are **not done** until someone has done them. Use a synthetic account.

| | iPhone, Safari | Android, Chrome |
|---|---|---|
| Sign in; the keyboard does not cover the password field or the button | ☐ | ☐ |
| Speaking: allow the microphone, record 30 s, play it back | ☐ | ☐ |
| Refuse the microphone: a sentence says what to do; allow it in the settings and go on | ☐ | ☐ |
| While recording: lock the screen, take a call, switch apps. What was recorded is kept or its loss is said | ☐ | ☐ |
| Switch to flight mode while uploading, then back: the recording can be sent again | ☐ | ☐ |
| Listening: play, pause, jump; the sound continues as expected with the screen locked | ☐ | ☐ |
| Writing: type 50 words, turn the phone, come back after 10 minutes: the text is there | ☐ | ☐ |
| Tutor: ask, leave the page while it works, come back: the answer or its state is there | ☐ | ☐ |

Screen reader (VoiceOver or TalkBack, and NVDA on a computer), and once with the keyboard alone:

- ☐ Move by headings through Overview, a Reading practice and an AI report; every heading makes sense out of context.
- ☐ The report says which mark belongs to which criterion, and that it is an estimate.
- ☐ Asking the Tutor: "working" and "finished" are spoken once, without moving the focus.
- ☐ Tab reaches everything, the focus is always visible, Escape closes dialogs and returns to where one was.
- ☐ Recording can be started, stopped and played without a mouse.
