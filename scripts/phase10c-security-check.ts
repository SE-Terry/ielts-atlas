/**
 * Phase 10C Examination Security, Post-Submission Visibility, and Privacy Verification.
 *
 * Runs against an isolated Phase 10C database (`DATABASE_URL`). Synthetic learner/exam
 * checks execute inside a rolled-back transaction so zero test accounts or rows remain.
 */

import { searchProfile } from "../packages/ai/retrieval";
import { protectedRecords } from "../packages/ai/tutor";
import { db, pool, rows, sql } from "../packages/database";

async function main() {
  const dbUrl = process.env.DATABASE_URL || "";
  if (!dbUrl || (/\/atlas(?:\?|$)/.test(dbUrl) && !process.env.ALLOW_NON_ISOLATED_DB)) {
    throw new Error("Run against an isolated DATABASE_URL (not production 'atlas').");
  }

  // 1. Verify held-out Cambridge calibration IDs are absent from knowledge_chunks
  const [{ heldOutInIndex }] = await rows<{ heldOutInIndex: number }>(sql`
    select count(*)::int "heldOutInIndex" from knowledge_chunks
    where record ~ '^cam(3|19|21)-ac-t[1-4]-w[12]$'`);

  // 2. Verify zero commercial/local-only chunks leak when external=true
  const localIds = new Set(
    (await rows<{ id: string }>(sql`select id from knowledge_chunks where local_only`)).map((r) => r.id),
  );
  const gtIds = new Set(
    (await rows<{ id: string }>(sql`select id from knowledge_chunks where module = 'General Training'`)).map(
      (r) => r.id,
    ),
  );

  // The learner gate is told to allow every package row, so that only the exclusions are tested here.
  const education = new Set((await rows<{ id: string }>(sql`select id from knowledge_chunks where locator like 'p10c:%'`)).map((r) => r.id));
  const unsubmittedOwner = "p10c-synthetic-unsubmitted-user";
  const hiddenUnsubmitted = await protectedRecords(unsubmittedOwner);
  const hiddenSet = new Set(hiddenUnsubmitted);

  const probes = [
    "True/False/Not Given verified answer Cambridge Reading",
    "Listening Note completion self-correction distractor Cambridge 21",
    "Task 1 overview map redevelopment process stages",
    "Speaking Part 2 narrative organization fluency coherence",
    "Subject-verb agreement articles countability remediation",
    "Textbook Tutor Metadata mindset complete exercises",
    "General Training letter complaint",
    "reading-item listening-item canonical ID answer key",
  ];

  let externalLocalLeaks = 0;
  let unsubmittedProtectedLeaks = 0;
  let gtLeaks = 0;
  let localEduHits = 0;

  for (const q of probes) {
    const extHits = await searchProfile(
      "general_tutor",
      q,
      { module: "Academic", external: true, excludeRecords: hiddenUnsubmitted, education },
      8,
    );
    externalLocalLeaks += extHits.filter((h) => localIds.has(h.id)).length;
    unsubmittedProtectedLeaks += extHits.filter((h) => hiddenSet.has(h.record)).length;
    gtLeaks += extHits.filter((h) => gtIds.has(h.id)).length;

    const locHits = await searchProfile(
      "general_tutor",
      q,
      { module: "Academic", external: false, excludeRecords: hiddenUnsubmitted, education },
      8,
    );
    unsubmittedProtectedLeaks += locHits.filter((h) => hiddenSet.has(h.record)).length;
    gtLeaks += locHits.filter((h) => gtIds.has(h.id)).length;
    localEduHits += locHits.length;
  }

  // 3. Verify canonical-ID probe for a protected item cannot bypass excludeRecords
  const [sampleReading] = await rows<{ item_id: string; section_id: string; paper_id: string | null }>(sql`
    select i.id item_id, s.id section_id, s.test_id paper_id
    from items i
    join publication p on p.v = i.v
    join blocks b on b.v = i.v and b.id = i.group_id
    join sections s on s.v = i.v and s.id = b.section_id
    where s.area = 'Academic Reading' and s.source = 'cambridge-21'
    order by i.id limit 1`);
  if (!sampleReading) throw new Error("No sample Cambridge 21 reading item found");

  const directProbeHits = await searchProfile(
    "general_tutor",
    `reading-item:${sampleReading.item_id} ${sampleReading.section_id}`,
    { module: "Academic", external: false, excludeRecords: hiddenUnsubmitted, education },
    10,
  );
  const directCanonicalLeak = directProbeHits.filter((h) => h.record === sampleReading.item_id).length;

  // 4. Transactional test: post-submission unlock vs active strict exam re-lock (rolled back cleanly)
  let stillHiddenWithoutMarks = false;
  let unlockedAfterPractice = false;
  let relockedDuringActiveExam = false;
  try {
    await db.transaction(async (tx) => {
      const [{ v }] = await rows<{ v: string }>(sql`select v from publication`, tx);
      const uid = "p10c-tx-learner";
      await tx.execute(
        sql`insert into "user"(id, name, email, "emailVerified") values (${uid}, 'Synthetic P10C', 'p10c-tx@atlas.invalid', true)`,
      );
      const [pr] = await rows<{ id: string }>(
        sql`insert into practices(owner, v, skill, mode, status, finished) values (${uid}, ${v}, 'reading', 'practice', 'completed', now()) returning id`,
        tx,
      );
      await tx.execute(
        sql`insert into selections(session_id, v, entity, ordinal) values (${pr.id}, ${v}, ${sampleReading.section_id}, 1)`,
      );

      // "Completed" alone opens nothing: the marked answers must be there too.
      stillHiddenWithoutMarks = new Set(await protectedRecords(uid, tx)).has(sampleReading.item_id);
      await tx.execute(sql`insert into submissions(session_id, payload, result) values (${pr.id}, '{}'::jsonb, '{}'::jsonb)`);
      const afterSubmitHidden = new Set(await protectedRecords(uid, tx));
      unlockedAfterPractice = !afterSubmitHidden.has(sampleReading.item_id);

      // Now open an active strict exam containing the same paper/section
      const composition = {
        generator: 1,
        module: "Academic",
        kind: "reading",
        tier: "exam",
        timing: "strict",
        seed: "p10c-test",
        v,
        title: "Synthetic Lock Test",
        notes: [],
        components: [
          {
            skill: "reading",
            paper: sampleReading.paper_id ?? sampleReading.section_id,
            sections: [{ id: sampleReading.section_id }],
          },
        ],
      };
      await tx.execute(
        sql`insert into exams(owner, request, module, kind, tier, timing, v, seed, generator, composition, status)
            values (${uid}, gen_random_uuid(), 'Academic', 'reading', 'exam', 'strict', ${v}, 'p10c-test', 1, ${JSON.stringify(composition)}::jsonb, 'in_progress')`,
      );
      const duringExamHidden = new Set(await protectedRecords(uid, tx));
      relockedDuringActiveExam = duringExamHidden.has(sampleReading.item_id);

      throw new Error("ROLLBACK_SYNTHETIC_TX");
    });
  } catch (e) {
    if (!(e instanceof Error) || e.message !== "ROLLBACK_SYNTHETIC_TX") throw e;
  }

  // Verify zero synthetic users persisted
  const [{ userCount }] = await rows<{ userCount: number }>(
    sql`select count(*)::int "userCount" from "user"`,
  );

  const report = {
    passed:
      heldOutInIndex === 0 &&
      externalLocalLeaks === 0 &&
      unsubmittedProtectedLeaks === 0 &&
      gtLeaks === 0 &&
      directCanonicalLeak === 0 &&
      stillHiddenWithoutMarks &&
      unlockedAfterPractice &&
      relockedDuringActiveExam &&
      userCount === 0,
    heldOutInIndex,
    protectedRecordsForUnsubmittedLearner: hiddenUnsubmitted.length,
    localOnlyChunksTotal: localIds.size,
    externalLocalLeaks,
    unsubmittedProtectedLeaks,
    directCanonicalLeak,
    gtLeaks,
    localEduHits,
    stillHiddenWithoutMarks,
    unlockedAfterPractice,
    relockedDuringActiveExam,
    syntheticUsersLeftBehind: userCount,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) process.exitCode = 1;
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => {});
  process.exit(1);
});
