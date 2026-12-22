# Phase 7.2 production stabilization

Follows [Phase 7.1](phase7-release-plan.md). No migration, resource, AI or configuration change.

| Issue | Cause | Change |
|---|---|---|
| Public sign-in page and link previews stayed on the previous release | `/login` was prerendered, so Next.js sent `s-maxage=31536000` and the front door kept it | The root layout renders per request; page HTML is `private, no-store`. Hashed files stay `immutable` |
| Sign-in lost its stylesheet after a switch | A new release directory lacks the previous build's hashed files | `deploy/release-static.mjs` carries over what the last two releases built themselves |
| "Continue from your last page" for an unopened book | The unit start was assigned before time fitting and weekly coverage, which can make that session optional | `placeTextbooks()` runs last and again whenever a stored plan is shown |
| Machine-specific paths and addresses in tracked docs | Handoff notes | Replaced with placeholders. Git history is unchanged |

## Release steps that change

1. After `pnpm build` and before starting the web services:
   `node deploy/release-static.mjs <release directory>`. It fails if two builds disagree on a file name.
2. Keep the last two release directories. Older ones are not needed for static files.
3. After the switch, purge the front door's cache only if a page was sent with a shared lifetime.
   `apps/web/e2e/smoke.spec.ts` checks that none is.
