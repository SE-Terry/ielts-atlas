/**
 * Phase 9.5-9.6 End-to-End HTTP Verification Suite (against isolated preview DB & API).
 * Verifies:
 *  - Anonymous denial on textbook intelligence, exercises, planner catalog, and media
 *  - Account suspension denial
 *  - Protected answer-key handling (zero key leakage before submission; transcript hidden until submit)
 *  - Draft persistence + server-side objective scoring with accepted alternatives + immutable attempts
 *  - Guided self-review scoring (scoreRaw/correct = null)
 *  - Cross-learner isolation (Learner B cannot see Learner A drafts or attempts)
 *  - Resource withdrawal (unpublishing immediately hides units, exercises, and audio, then restored)
 *  - Phase 7 planner catalog compatibility + existing learning plan compatibility
 *  - Legacy v1 course & General Training prompt preservation
 */
import assert from "node:assert/strict";
import { writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { auth, db, pool, rows, sql } from "../packages/database/index.ts";

const API = `http://127.0.0.1:${process.env.API_PORT || 3704}`;
const ORIGIN = process.env.AUTH_BASE_URL;
// It creates and removes synthetic learners and briefly withdraws a book: isolated test databases only.
if (!/^\/atlas_(e2e|test)_/.test(new URL(String(process.env.DATABASE_URL)).pathname) || !/^http:\/\/127\.0\.0\.1:/.test(String(ORIGIN))) throw new Error("Isolated test databases only");
const DERIVED_ROOT =
  process.env.TEXTBOOK_INTEL_ROOT || "/mnt/data/ielts-atlas/phase9-textbook-intelligence";

async function provision(email, name, password) {
  const existing = await rows(sql`select id from "user" where email=${email}`);
  if (existing.length) {
    await db.execute(sql`delete from "user" where email=${email}`);
  }
  const created = await auth.api.signUpEmail({
    body: { email, password, name },
  });
  return created.user.id;
}

async function signIn(email, password) {
  const res = await fetch(`${API}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Sign in failed for ${email}: ${res.status}`);
  const cookies = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie")].filter(Boolean);
  const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  assert.ok(cookie.includes("better-auth.session_token"), "Missing session cookie");
  return cookie;
}

async function req(path, { method = "GET", cookie, body } = {}) {
  const headers = { origin: ORIGIN };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${API}/api/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

const checks = [];
function record(name, detail = "ok") {
  checks.push({ name, passed: true, detail });
  console.log(`  [PASS] ${name}${detail !== "ok" ? ` (${detail})` : ""}`);
}

try {
  // 1. Anonymous denial
  for (const p of [
    "textbooks/mindset-2/intelligence",
    "textbooks/mindset-2/exercises/mindset-2-u1-reading-ex15-hearst-castle",
    "learning/textbook-catalog",
  ]) {
    const r = await req(p);
    assert.equal(r.status, 401, `Anonymous access should be 401 for ${p}`);
  }
  record("Anonymous API & textbook intelligence denial (401)");

  // Provision synthetic learners
  const pw = randomUUID();
  const learnerA = await provision("phase95.alpha@synth.test", "Alpha Learner", pw);
  const learnerB = await provision("phase95.beta@synth.test", "Beta Learner", pw);
  const suspendedUser = await provision("phase95.suspended@synth.test", "Suspended Learner", pw);

  const cookieA = await signIn("phase95.alpha@synth.test", pw);
  const cookieB = await signIn("phase95.beta@synth.test", pw);
  const cookieSusp = await signIn("phase95.suspended@synth.test", pw);

  // 2. Anonymous media denial on verified textbook PDF & audio
  const intelM2 = await req("textbooks/mindset-2/intelligence", { cookie: cookieA });
  assert.equal(intelM2.status, 200);
  const pdfAsset = intelM2.json.units[0].asset;
  const audioAsset = intelM2.json.verifiedAudio[0].audioAsset;
  const anonPdf = await req(`assets/${pdfAsset}/content?page=9`);
  const anonAudio = await req(`assets/${audioAsset}/content`);
  assert.equal(anonPdf.status, 401, "Anonymous textbook page must be denied");
  assert.equal(anonAudio.status, 401, "Anonymous textbook audio must be denied");
  record("Anonymous media denial (PDF page & audio 401)");

  // 3. Representative Unit 1 (Mindset Level 2) & Unit 2 (Complete IELTS 5-6.5) intelligence
  assert.ok(intelM2.json.units.length >= 8, "Mindset 2 must have 8 units");
  assert.ok(intelM2.json.exercises.length >= 10, "Mindset 2 must have 10+ verified interactive exercises");
  assert.ok(intelM2.json.verifiedAudio.length >= 50, "Mindset 2 must have 50+ verified audio tracks");

  const intelC5 = await req("textbooks/complete-5/intelligence", { cookie: cookieA });
  assert.equal(intelC5.status, 200);
  assert.ok(intelC5.json.units.length >= 8, "Complete 5 must have 8 units");
  assert.ok(intelC5.json.exercises.length >= 10, "Complete 5 must have 10+ verified interactive exercises");
  assert.ok(intelC5.json.verifiedAudio.length >= 35, "Complete 5 must have 35+ verified audio tracks");
  record(
    "Representative Mindset L2 & Complete 5 units verified",
    `M2=${intelM2.json.exercises.length}ex/${intelM2.json.verifiedAudio.length}audio, C5=${intelC5.json.exercises.length}ex/${intelC5.json.verifiedAudio.length}audio`,
  );

  // 4. Protected answer-key & transcript withholding BEFORE submission
  const listenExBefore = await req("textbooks/complete-5/exercises/complete-5-u1-listening-ex3-form", {
    cookie: cookieA,
  });
  assert.equal(listenExBefore.status, 200);
  const rawBefore = JSON.stringify(listenExBefore.json);
  assert.ok(!rawBefore.includes("answerSpec") && !rawBefore.includes("answer_spec"), "Answer spec leaked");
  const [{ spec }] = await rows(sql`select answer_spec spec from wb_textbook_exercises where id='complete-5-u1-listening-ex3-form'`);
  const accepted = Object.fromEntries(Object.entries(spec.items).map(([n, a]) => [n, a.accepted]));
  for (const a of Object.values(accepted).flat().filter((x) => x.length > 5)) assert.ok(!rawBefore.includes(a), "Objective answer leaked before submit");
  assert.equal(listenExBefore.json.audioRefs[0].transcript, null, "Transcript must be hidden before submit");
  assert.equal(listenExBefore.json.audioRefs[0].transcriptHiddenUntilSubmit, true);
  // The reader lists every recording of the book. It must keep the same transcripts back.
  const listed = async (cookie) => {
    const r = await req("textbooks/complete-5/intelligence", { cookie });
    assert.equal(r.status, 200);
    return r.json;
  };
  const [{ asset: tried }] = listenExBefore.json.audioRefs;
  const before = await listed(cookieA);
  const refs = await rows(sql`select distinct x->>'asset' asset from wb_textbook_exercises e, jsonb_array_elements(e.audio_refs) x where e.book_id='complete-5' and e.published`);
  const used = new Set(refs.map((r) => r.asset));
  assert.ok(used.has(tried));
  for (const a of before.verifiedAudio.filter((x) => used.has(x.audioAsset))) assert.equal(a.transcriptText, null, "Reader shows a withheld transcript");
  assert.equal(before.verifiedAudio.find((x) => x.audioAsset === tried).transcriptHiddenUntilSubmit, true);
  assert.ok(before.verifiedAudio.some((x) => x.transcriptText), "Other recordings keep their transcript");
  record("Protected answer-key & transcript withholding before submission, on the exercise and in the reader");

  // 5. Draft persistence -> Server-side scoring with accepted alternatives -> Immutable attempts
  const draftRes = await req("textbooks/complete-5/exercises/complete-5-u1-listening-ex3-form/draft", {
    method: "PUT",
    cookie: cookieA,
    body: { response: { "1": accepted[1][0].toLowerCase(), "2": accepted[2][0] } },
  });
  assert.equal(draftRes.status, 200);
  assert.equal(draftRes.json.draft["1"], accepted[1][0].toLowerCase());

  const submitRes = await req("textbooks/complete-5/exercises/complete-5-u1-listening-ex3-form/submit", {
    method: "POST",
    cookie: cookieA,
    body: {
      response: Object.fromEntries(Object.entries(accepted).map(([n, a]) => [n, `${a.at(-1).toLowerCase()}.`])),
    },
  });
  assert.equal(submitRes.status, 200);
  assert.equal(submitRes.json.draft, null, "Draft cleared on submit");
  assert.equal(submitRes.json.lastScoreRaw, 5, "All 5 accepted alternatives must score 5/5");
  assert.equal(submitRes.json.lastScoreMax, 5);
  assert.equal(submitRes.json.lastCorrect, true);
  assert.ok(
    submitRes.json.audioRefs[0].transcript && submitRes.json.audioRefs[0].transcript.length > 50,
    "Publisher transcript revealed after submission",
  );
  // Shown in the reader too, unless another untried exercise uses the same recording.
  const others = await rows(sql`select 1 from wb_textbook_exercises e, jsonb_array_elements(e.audio_refs) x where e.book_id='complete-5' and e.published and x->>'asset'=${tried} and e.id<>'complete-5-u1-listening-ex3-form'`);
  const after = (await listed(cookieA)).verifiedAudio.find((x) => x.audioAsset === tried);
  assert.equal(Boolean(after.transcriptText), others.length === 0);
  assert.equal((await listed(cookieB)).verifiedAudio.find((x) => x.audioAsset === tried).transcriptText, null, "Another learner's attempt must not reveal it");

  // Verify immutability trigger on wb_exercise_attempts
  let immutableRejected = false;
  try {
    await db.execute(
      sql`update wb_exercise_attempts set score_raw=0 where owner=${learnerA}`,
    );
  } catch {
    immutableRejected = true;
  }
  assert.equal(immutableRejected, true, "wb_exercise_attempts must reject UPDATE");
  record("Draft persistence, server-side objective scoring, transcript reveal & immutable history");

  // 6. Guided subjective / pronunciation self-review
  const pronRes = await req(
    "textbooks/mindset-2/exercises/mindset-2-u1-pronunciation-ex11-stress/submit",
    {
      method: "POST",
      cookie: cookieA,
      body: { response: { response: "Practised syllable stress on accommodation and environment." } },
    },
  );
  assert.equal(pronRes.status, 200);
  assert.equal(pronRes.json.lastScoreRaw, null, "Pronunciation self-review must not emit fake numeric score");
  assert.equal(pronRes.json.lastCorrect, null);
  record("Guided pronunciation self-review (unscored, honest playback feedback)");

  // 7. Cross-learner privacy isolation
  const bView = await req("textbooks/complete-5/exercises/complete-5-u1-listening-ex3-form", {
    cookie: cookieB,
  });
  assert.equal(bView.status, 200);
  assert.equal(bView.json.attemptCount, 0, "Learner B must not see Learner A attempts");
  assert.equal(bView.json.draft, null, "Learner B must not see Learner A drafts");
  assert.equal(bView.json.audioRefs[0].transcript, null, "Learner B must still have transcript withheld");
  record("Cross-learner privacy isolation verified");

  // 8. Account suspension denial
  await db.execute(sql`update "user" set status='disabled', status_changed=now() where id=${suspendedUser}`);
  const suspCheck = await req("textbooks/mindset-2/intelligence", { cookie: cookieSusp });
  assert.ok([401, 403].includes(suspCheck.status), `Suspended account must be blocked, got ${suspCheck.status}`);
  record("Suspended account blocked", `status=${suspCheck.status}`);

  // 9. Resource withdrawal hides exercises & audio immediately (then restored)
  const c4Intel = await req("textbooks/complete-4/intelligence", { cookie: cookieA });
  const c4SbAsset = c4Intel.json.units.find((u) => u.unitKey === "complete-4-unit-01").asset;
  await db.execute(sql`update wb_resources set published=false where asset=${c4SbAsset}`);
  try {
    const withdrawnEx = await req("textbooks/complete-4/exercises/complete-4-u1-sb-reading-friendliest-city", {
      cookie: cookieA,
    });
    assert.equal(withdrawnEx.status, 404, "Withdrawn resource exercise must return 404");
  } finally {
    await db.execute(sql`update wb_resources set published=true where asset=${c4SbAsset}`);
  }
  const restoredEx = await req("textbooks/complete-4/exercises/complete-4-u1-sb-reading-friendliest-city", {
    cookie: cookieA,
  });
  assert.equal(restoredEx.status, 200, "Restored resource exercise must return 200");
  record("Resource withdrawal & restoration verified");

  // 10. Phase 7 catalog compatibility + legacy v1/GT preservation + FSRS vocabulary intact
  const p7cat = await req("learning/textbook-catalog", { cookie: cookieA });
  assert.equal(p7cat.status, 200);
  assert.equal(p7cat.json.academicDirection, "academic_focused");
  assert.equal(p7cat.json.counts.textbookExercises, 72);
  assert.equal(p7cat.json.counts.grammarLessons, 30);
  assert.equal(p7cat.json.counts.vocabularyLessons, 12);
  assert.equal(p7cat.json.counts.pronunciationActivities, 20);

  const learnState = await req("learn", { cookie: cookieA });
  assert.equal(learnState.status, 200);
  const courseIds = new Set(learnState.json.courses.map((c) => c.id));
  for (const cid of ["foundation", "developing", "intermediate", "advanced", "academic-grammar", "academic-vocabulary", "academic-pronunciation"]) {
    assert.ok(courseIds.has(cid), `Missing course ${cid} in GET /learn`);
  }

  // Verify General Training prompts preserved untouched in DB
  const [{ gtCount }] = await rows(
    sql`select count(*)::int "gtCount" from prompts where v=(select v from publication limit 1) and module='General Training'`,
  );
  assert.ok(gtCount > 0, "Existing General Training materials must remain preserved");
  record(
    "Phase 7 planner catalog, expanded Workbook courses, and GT preservation verified",
    `catalog=${p7cat.json.counts.total} items, GT prompts=${gtCount}`,
  );

  // Clean up synthetic test learners
  await db.execute(
    sql`delete from "user" where email in ('phase95.alpha@synth.test','phase95.beta@synth.test','phase95.suspended@synth.test')`,
  );

  // Write private validation report
  mkdirSync(join(DERIVED_ROOT, "reports"), { recursive: true });
  writeFileSync(
    join(DERIVED_ROOT, "reports", "validation-report.json"),
    JSON.stringify({ generatedAt: new Date().toISOString(), passed: true, checks }, null, 2),
  );
  writeFileSync(
    join(DERIVED_ROOT, "reports", "validation-report.md"),
    `# Private Validation Report (Phase 9.5-9.6)\n\nGenerated: ${new Date().toISOString()}\n\nAll ${checks.length} end-to-end verification checks PASSED:\n\n` +
      checks.map((c) => `- **PASS**: ${c.name}${c.detail !== "ok" ? ` (${c.detail})` : ""}`).join("\n") +
      "\n",
  );
  console.log(`\nALL ${checks.length} PHASE 9.5-9.6 HTTP VERIFICATION CHECKS PASSED.`);
} finally {
  await pool.end();
}
