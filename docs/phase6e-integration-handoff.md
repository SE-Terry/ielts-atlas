# Phase 6E release handoff

Review integration/phase6e-unified-release in /home/terry/Project/ielts-atlas-release. Main and Passport were e7d6070, Workbook 7cd9e79, learner candidate 3945f03, private admin 0a5f5ba. The shared parent 2b1739f already contained the functional Passport merge. Merge 4e38bb4 was clean. The admin worktree was clean. No unrelated main changes were imported.

| Commit | Change |
|---|---|
| dd54ed5 | Active account enforcement and migration 071 |
| f41b42b | Intake verification, page review and withdrawal |
| 7adfc63 | Test isolation and cross-application regression coverage |
| 2cb777d | Final whitespace correction |

Use git rev-parse HEAD and compare to the private reports/phase6e-final-report.md before approving a release. See [architecture](phase6e-unified-architecture.md), [deployment](phase6e-deployment.md) and [recovery](phase6e-rollback.md). Phase 6E supersedes earlier migration, preview and service proposals.

## Review environment

Loopback ports 3660 and 3661 serve the learner app and API. Ports 3662 and 3663 serve admin web and API. The review host stores isolated synthetic credentials in reports/e/owner.json and reports/e/learner.json. Both applications use atlas_e2e_preview6e on port 55472. This synthetic clone has no production rows. Keep the preview private. Use separate browser profiles for owner and learner. Run tests on their own fixtures, never the paired preview.

The reviewed artifacts live under the separate private phase6e data directory. Assets use hard links to immutable objects. Removing a link is not an independent backup. The commercial source remains outside the checkout. Operator approval is needed before synchronizing reviewed grants to production.

## Acceptance checks

1. With Tailscale connected, the owner opens the portal root on 9443 and signs in. Verify the owner also gets normal learner access. Create a disposable synthetic learner only on the isolated preview. Check the same book under both identities, independent notes, audio seeking, saved page and Workbook draft.
2. Connect as an ordinary learner on the tailnet. The portal login may load but credentials must not grant owner access. Verify an anonymous admin API request returns 401. In preview suspend the synthetic learner and retry the old tab and a fresh login. Restore, sign in again and confirm the saved position remains.
3. Outside the tailnet, turn Tailscale and Wi-Fi off on a cellular device. Confirm the public learner site loads and /api/admin/me returns 404. Open https://hpe-ubuntu.tail4ed3a9.ts.net:9443/ in a new private tab. No HTTP response, including a login or 401, should be reachable. Repeat on an unrelated internet connection without Tailscale. Reconnect to confirm the portal still works. Preserve routes 443, 8443, 9443 and 10000.
4. Physical iPhone Safari requires a secure origin. On an approved HTTPS learner environment allow the microphone, record a short Speaking answer, stop, play it back and retry. Check the experimental warning and recovery after navigating away. Use no paid review for this check.
5. With VoiceOver or NVDA, navigate menus, reader page selection, bookmark, playback, grade feedback, form errors and admin confirmation dialogs by keyboard. Verify labels, focus restoration and live status announcements.

Do not infer device, assistive technology or external network results from emulation. No production switch, merge to main, push or off-host copy is authorized by this handoff.
