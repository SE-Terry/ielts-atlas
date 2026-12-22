# Phase 7 compatibility

Based on 2fafc99. No migration or replacement of learning state. Keep using the publication version and entity ID together. The isolated publisher clones the existing version and adds private reviewed material. The original Writing, Speaking and vocabulary identifiers survive. Use canonical IDs for repeat suppression, preserve source IDs for presentation and pin history to its version.

Use existing section area, group kinds, number ranges, approved pages, audio and paper membership. Full recordings are long activities. Exclude them from short diagnostics and do not count a recording as a single independent part. Use the Reading and Listening catalogues for focused practice. Use the three curated Speaking groups for thematic practice only. Unknown CEFR, difficulty, duration, topic and prerequisites must stay unknown. Never infer a learner weakness from missing content.

Reconcile changes to learning/store.ts and learning/diagnostics.ts with the active planner. Test fresh learners, revoked content, completed sessions and changed publications in a synthetic fixture. Confirm recommendations open the intended version. Keep the admin coverage query private. See [resource contract](phase9-phase8-resource-contract.md).
