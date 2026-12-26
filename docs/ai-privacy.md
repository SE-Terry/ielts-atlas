# AI privacy

- **Default local.** A learner's work goes to Google only after they choose a cloud mode and
  accept the disclosure (consent version and time are stored; the job records the version).
- **Tutor questions are named in the notice (2026-12-23).** The first notice, `cloud-2026-12-17`,
  covered Writing answers only. It stays valid for the cloud reviewer. A tutor question goes to
  Gemini only after the learner agreed to `cloud-2026-12-23`. Until then, and always for private
  material, the model on this server answers. That every learner has the features is not a consent.
- **Recordings need their own consent (Phase 5.2).** Agreeing to send Writing answers never
  covers voice recordings. Before any recording is sent, the learner must accept the recording
  disclosure (version `audio-2026-12-19`, stored with its time in `learner_ai_preferences`;
  withdrawn in Settings). The job stores the version; the worker re-checks it before calling
  Gemini. A learner can also keep any single recording local. Local-only Speaking sends neither
  audio nor transcript to Google, and its report says it is one local reviewer, not a consensus.
- **What Gemini receives:** for an assessment the question, the learner's response or recording, the
  official rubric, cloud-eligible references, and for consolidation the two reviews; for the tutor
  the question, that conversation, cloud-eligible passages and the record asked about. Never: account
  details, passwords, sessions, other learners' data, unrelated history, private files, Legacy MsG
  content or other local-only sources (default-deny source policy, enforced in SQL, in the
  vector filter and after fusion).
- **Pictures of Writing Task 1 (2026-12-26).** With the learner's consent Gemini gets the picture of the
  task for the 1,057 charts, maps and processes Atlas drew and for six official sample pages. They
  say nothing about a learner. The owner allowed it on 2026-12-26 (`AI_ATLAS_VISUAL_CLOUD_ENABLED`);
  the notice names it, and who had agreed before was not asked again. The 15 private pictures
  (`legacy-msg`) are read by the model on this server only: no switch and no row in the policy table
  opens them (`pictureMayLeave` in `packages/ai/assessment/evidence.ts`), and a review written from
  one is never shown to Gemini either.
- **Word look-up (Google Cloud Translation, not Gemini).** Selecting a word sends that word alone to
  Google, and only if a dictionary or the word list has it, in the dictionary's spelling. Never the
  sentence, the page, a learner's writing or who asked. The answer is kept without a learner and used
  for everybody. What is kept about a learner: how many new words they asked for on a day, for the
  daily limit, and whether they switched the Vietnamese off (Settings). This is separate from the
  consents above. The Cambridge button opens Cambridge's own site with the word in the address;
  nothing goes there before it is pressed. See `docs/word-look-up.md`.
- **Words learners add themselves** stay on this server: the word, meaning, example and Vietnamese they write go to no
  model and not to Google. Only a word a dictionary already knows is translated, as in any look-up. They are deleted with
  the account.
- **Google's terms (paid tier):** not used to improve products; limited logging for abuse
  detection; requests are sent with `store: false`.
- **Storage:** recordings mode 600 outside any web root, owner-only streaming and deletion,
  180-day retention; transcripts, reviews and tutor conversations are learner-owned rows deleted
  with the account.
- **Reports and Git:** no learner submissions, credentials or licensed rubric text.
- **Prompt injection:** models have no tools and no access to files, the database, a shell or the
  network, and get the asking learner's own records only. What a learner or a document says stands
  between marks with a code that is new in every request (`packages/ai/fence.ts`), so a text cannot
  close them and go on in the application's name; a reminder follows it, so it does not have the last
  word. An answer with the marks in it is refused. The tutor helps with IELTS and English only.
  This makes a trick harder, not impossible: a model can still be talked into a wrong sentence, which
  only the learner who asked sees. `packages/ai/test/fence.test.ts` checks how requests are built;
  `scripts/ai-tricks.ts` puts tricks, off-topic questions, essays and speech to the real local model
  and is run before a release that changes a prompt or the model.
