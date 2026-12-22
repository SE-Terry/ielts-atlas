# Academic intake for Claude and AGY

Use the existing versioned catalogue. Submit a private manifest with the fields below. Keep files and keys in private staging. The following synthetic example carries no approvals.

```json
{"id":"example-lecture","version":"fixture-v1","source":"synthetic","edition":"fixture","module":"shared","skill":"listening","kind":"part","part":4,"groupIds":["example-group"],"numbers":[31,40],"asset":"example-pages","audio":"example-recording","startMs":0,"endMs":310000,"keyRef":"example-key","transcriptRef":"example-script","topic":"ecology","objective":"note completion","difficulty":null,"confidence":null,"durationSeconds":310,"evidence":[],"eligible":false,"published":false,"withdrawn":false,"practiceReady":false,"assessmentReady":false,"mockReady":false}
```

AGY should include the original digest and edition, permitted page ranges, question instructions, numbering, diagrams, accepted variants and evidence for every link. For audio, include track digest, pause and direction checks, and exact script boundaries. Distinguish classroom material, independent practice, an intact paper and a compatible component. Keep teacher, withdrawn and unverified dependencies private. Use a new revision for corrections.

Claude should scope selection to Academic Reading and Writing plus shared Listening and Speaking. Recheck the active version, resource grants and withdrawals at launch. Keep prior sessions pinned. Use stable IDs with version, never list indices. Absence of affirmative certification excludes mock use. Never infer approval from item count. Independent practice does not establish compatibility with another paper. A complete recording does not imply independent parts. Do not double-select a recording and its extracts. Preserve unknown difficulty and confidence as null.
