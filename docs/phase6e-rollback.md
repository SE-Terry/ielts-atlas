# Rollback boundaries

Stop new writes and pause dispatch. Preserve diagnostics, post-switch writes and audit events. Record the failure boundary and affected users. Never restore the old pre-admin dump over a newer database as an ordinary rollback.

- **Code** — revert the release pointer to the verified previous artifacts or the original learner and admin checkouts. Confirm both old builds can use the current schema. Keep 071 if compatible, since older learner code lacks the application-level suspension check.
- **Services** — restore saved units, environment paths and drop-ins, reload the user manager, restart only switched APIs, web applications and worker in dependency order. Check enablement, health and the four routes. No network reset.
- **Resource publication** — withdraw affected assets and restore reviewed grants, page sets, mapping and publication versions from the matched snapshot. Preserve later personal records and newly imported originals.
- **Schema** — retain compatible additive changes. On failure before commit, inspect both Better Auth changes and the migration ledger. Prefer an independently rehearsed forward repair. Removing session protections requires compensating access controls and explicit approval. Never delete a ledger row as a substitute for recovery.
- **Full restoration** — only after a disaster-recovery decision, restore the fresh pre-switch database into a separate instance, verify hashes, roles, sessions, foreign keys and audit records, reconcile all newer writes, then coordinate the database, media, private grants and configuration switch together. Re-run privacy checks, disable compromised sessions and verify queued jobs before reopening.

## Phase 6F first switch

Before the first pointer exists, capture the original service definitions and running build trees separately. If rollback is needed, fence writes, stop the worker and switched listeners, remove only newly installed 60-release.conf overrides or restore their saved predecessors, restore the prior pointer state and verify the preserved build paths before user daemon-reload. Start APIs, check health, start frontends, then resume the worker after queue reconciliation. If older code cannot safely enforce disabled accounts, keep affected access closed until repaired. Do not undo main with a hard reset. Review any later source revert separately. Repeat the [acceptance checks](phase6f-release.md) after recovery.
