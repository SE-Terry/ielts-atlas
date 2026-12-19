# AI privacy

- **Default local.** A learner's work goes to Google only after they choose a cloud mode and
  accept the disclosure (consent version and time are stored; the job records the version).
- **Recordings need their own consent (Phase 5.2).** Agreeing to send Writing answers never
  covers voice recordings. Before any recording is sent, the learner must accept the recording
  disclosure (version `audio-2026-12-19`, stored with its time in `learner_ai_preferences`;
  withdrawn in Settings). The job stores the version; the worker re-checks it before calling
  Gemini. A learner can also keep any single recording local. Local-only Speaking sends neither
  audio nor transcript to Google, and its report says it is one local reviewer, not a consensus.
- **What Gemini receives:** the question, the learner's response or recording, the official
  rubric, cloud-eligible references, and for consolidation the two reviews. Never: account
  details, passwords, sessions, other learners' data, unrelated history, private files, Legacy MsG
  content or other local-only sources (default-deny source policy, enforced in SQL, in the
  vector filter and after fusion).
- **Google's terms (paid tier):** not used to improve products; limited logging for abuse
  detection; requests are sent with `store: false`.
- **Storage:** recordings mode 600 outside any web root, owner-only streaming and deletion,
  180-day retention; transcripts, reviews and tutor conversations are learner-owned rows deleted
  with the account.
- **Reports and Git:** no learner submissions, credentials or licensed rubric text.
- **Prompt injection:** learner text, transcripts and references are delimited data; models have
  no tools or access to files, database, shell or network.
