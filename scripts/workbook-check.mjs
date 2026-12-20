import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:55472");
assert.ok(["/atlas_integration_e2e", "/atlas_workbook_e2e"].includes(db.pathname));
const base = new URL(process.env.DATABASE_URL).pathname === "/atlas_integration_e2e" ? "http://127.0.0.1:3633" : "http://127.0.0.1:3613";
const origin = new URL(process.env.DATABASE_URL).pathname === "/atlas_integration_e2e" ? "http://127.0.0.1:3632" : "http://127.0.0.1:3612";
assert.equal(process.env.API_INTERNAL_URL, base);
assert.equal(process.env.AUTH_BASE_URL, origin);
assert.equal(process.env.AI_ENABLED, "false");
process.env.ALLOW_SIGNUP = "true";
const { auth, pool } = await import("../packages/database/index.ts");
async function learner() {
  const email = crypto.randomUUID() + "@workbook.test",
    password = crypto.randomUUID();
  await auth.api.signUpEmail({ body: { email, password, name: "Local learner" } });
  const res = await fetch(base + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.get("set-cookie").split(";")[0];
}
const a = await learner(),
  b = await learner();

const times = {};
async function req(
  path,
  body,
  method = body ? "POST" : "GET",
  status = 200,
  cookie = a,
  metric,
  headers = {},
) {
  const start = performance.now();
  const result = await fetch(base + "/api/v1/" + path, {
    method,
    headers: { origin, cookie, ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(result.status, status, method + " " + path + " got " + result.status + " expected " + status);
  if (path.startsWith("assets/") && result.ok)
    assert.match(result.headers.get("cache-control") ?? "", /private, no-store/);
  const data = result.headers.get("content-type")?.includes("json")
    ? await result.json()
    : Buffer.from(await result.arrayBuffer());
  if (metric) (times[metric] ??= []).push(performance.now() - start);
  return data;
}
await req("learn", null, "GET", 401, "");
const initial = await req("learn", null, "GET", 200, a, "courseCatalogue");
assert.equal(initial.courses.length, 4);
assert.doesNotMatch(JSON.stringify(initial), /"answers"|"explanation"|\/mnt\//);
const books = await req("textbooks", null, "GET", 200, a, "books");
assert.equal(books.length, 8);
assert.doesNotMatch(JSON.stringify(books), /\/mnt\/|\.\.\//);
const guide = books.find((x) => x.id === "field-guide");
const pdf = guide.resources.find((r) => r.pages.length).id;
const audio = guide.resources.find((r) => !r.pages.length).id;
const content = (id) => "assets/" + id + "/content";
const late = await learner();

for (const account of [b, late]) {
  assert.deepEqual(await req("textbooks", null, "GET", 200, account), books);
  assert.deepEqual((await req("learn", null, "GET", 200, account)).courses, initial.courses);
  assert.equal(
    (await req(content(pdf) + "?page=1", null, "GET", 200, account)).subarray(1, 4).toString(),
    "PNG",
  );
  assert.equal(
    (await req(content(audio), null, "GET", 206, account, undefined, { Range: "bytes=0-63" })).length,
    64,
  );
}
await req(content(pdf) + "?page=1", null, "GET", 401, "");
// Exercise every reviewed book when the operator has staged real resources.
// Private content and asset identifiers never go to the test log.
let documents=0,recordings=0,links=0;
for (const book of books.filter(x=>x.id!=="field-guide")) {
  const tracks=book.resources.filter(x=>x.mime.startsWith("audio/"));
  for (const file of book.resources.filter(x=>x.pages.length)) {
    documents++;
    for (const cookie of [a,b,late]) {
      const image=await req(content(file.id)+"?page="+file.pages[0],null,"GET",200,cookie);
      assert.equal(image.subarray(1,4).toString(),"PNG");
    }
    await req(content(file.id),null,"GET",404);
    await req(content(file.id)+"?page="+file.pages[0],null,"GET",401,"");
    const blocked=Math.max(...file.pages)+1;
    await req(content(file.id)+"?page="+blocked,null,"GET",404);
    await req("textbooks/"+book.id+"/page?asset="+file.id+"&page="+blocked,null,"GET",404);
    for(const [page,ids] of Object.entries(file.linkedAudio??{})){
      assert.ok(file.pages.includes(Number(page)));
      for(const id of ids) {
        assert.ok(tracks.some(t=>t.id===id));
        assert.equal((await req(content(id),null,"GET",206,a,undefined,{Range:"bytes=0-127"})).length,128);
        links++;
      }
    }
  }
  if(tracks.length){
    for(const cookie of [a,b,late]){
      assert.equal((await req(content(tracks[0].id),null,"GET",206,cookie,undefined,{Range:"bytes=0-63"})).length,64);
    }
    await req(content(tracks[0].id),null,"GET",401,"",undefined,{Range:"bytes=0-63"});
    recordings+=tracks.length;
  }
}
console.log("Shared documents, catalogue tracks and page links checked",documents,recordings,links);
// Only in the disposable workbook database. Restore the exact set even on assertion failure.
const withdrawn = await pool.query(
  "update wb_resources set published=false where v='atlas-learning-v1' and book='field-guide' and published returning asset",
);
try {
  assert.ok(withdrawn.rows.some((r) => r.asset === audio) && withdrawn.rows.some((r) => r.asset === pdf));
  for (const who of [a, b, late]) {
    await req(content(pdf) + "?page=1", null, "GET", 404, who);
    await req(content(audio), null, "GET", 404, who);
    await req("assets/" + audio, null, "GET", 404, who);
    await req(`textbooks/field-guide/page?asset=${pdf}&page=1`, null, "GET", 404, who);
    assert.deepEqual(
      await req(`textbooks/field-guide/search?asset=${pdf}&q=evidence`, null, "GET", 200, who),
      [],
    );
    assert.deepEqual(
      (await req("textbooks", null, "GET", 200, who)).find((x) => x.id === guide.id).resources,
      [],
    );
  }
} finally {
  await pool.query(
    "update wb_resources set published=true where v='atlas-learning-v1' and book='field-guide' and asset=any($1::text[])",
    [withdrawn.rows.map((r) => r.asset)],
  );
  await pool.end();
}
console.log("Unpublished files denied to all accounts including media, page text and search");
console.log("Shared catalogue, authenticated media and automatic access for a new account passed");
await req(content(pdf), null, "GET", 404);
await req(`textbooks/field-guide/page?asset=${pdf}&page=4`, null, "GET", 404);
await req(`textbooks/mindset-1/page?asset=${pdf}&page=1`, null, "GET", 404);
assert.match((await req(`textbooks/field-guide/page?asset=${pdf}&page=2`)).body, /bookshop/);
await req(content(pdf) + "?page=4", null, "GET", 404);
await req(content(audio), null, "GET", 401, "");
await req(content(audio), null, "GET", 401, "", undefined, {Range:"bytes=0-63"});
assert.equal(
  (await req(content(pdf) + "?page=2", null, "GET", 200, a, "pdf")).subarray(1, 4).toString(),
  "PNG",
);
assert.equal((await req(content(audio), null, "GET", 206, a, "range", { Range: "bytes=0-63" })).length, 64);
assert.ok((await req("textbooks/field-guide/search?asset=" + pdf + "&q=evidence")).length);
await req("textbooks/mindset-1", { resource: pdf, page: 2 }, "PUT", 404);
await req("textbooks/field-guide", { resource: pdf, page: 2, marks: [2] }, "PUT");
await req("textbooks/mindset-1", { unit: "2", ownPage: 27, review: "2027-01-05" }, "PUT");
assert.equal((await req("textbooks")).find((x) => x.id === "mindset-1").position.ownPage, 27);
assert.ok((await req("textbooks", null, "GET", 200, b)).every((x) => !Object.keys(x.position).length));
await req("textbooks/field-guide", { resource: pdf, page: 3, marks: [1, 3] }, "PUT", 200, b);
for (const [account, page, marks] of [
  [a, 2, [2]],
  [b, 3, [1, 3]],
]) {
  const pos = (await req("textbooks", null, "GET", 200, account)).find(
    (x) => x.id === "field-guide",
  ).position;
  assert.equal(pos.page, page);
  assert.deepEqual(pos.marks, marks);
}
const scope = "book:mindset-1";
for (const body of ["test", "updated", ""]) {
  await req("learn/note", { scope, body }, "PUT");
  assert.equal((await req("learn")).notes[0]?.body ?? "", body);
  assert.deepEqual((await req("learn", null, "GET", 200, b)).notes, []);
}
for (const { id, version } of initial.courses) {
  const pkg = JSON.parse(readFileSync("courses/" + id + ".json", "utf8"));
  const items = pkg.units.flatMap((u) => u.lessons.flatMap((l) => l.activities));
  const enrollment = { course: id, version };
  const s = await req("learn/enroll", enrollment);
  const path = "learn/sessions/" + s.id;
  assert.equal(s.current, items[0].id);
  assert.equal((await req("learn/enroll", enrollment)).id, s.id);
  await req(path, { active: false }, "PUT", 404, b);
  await req(path, { active: false }, "PUT");
  await req(path, { current: s.current }, "PUT", 409);
  await req(path, { active: true }, "PUT");
  await req(path, { current: "missing" }, "PUT", 400);
  await req(path, { activity: s.current, response: ["my draft"] }, "PUT", 200, a, "draft");
  assert.deepEqual((await req("learn")).sessions.find((r) => r.id === s.id).drafts[s.current], ["my draft"]);
  if (id === "foundation") {
    const wrong = await req(path, { activity: s.current, response: ["card"] });
    assert.deepEqual(wrong.due, [s.current]);
    assert.deepEqual(wrong.attempts[0].answers, ["passport"]);
    const other = await req("learn/enroll", enrollment, "POST", 200, b);
    assert.notEqual(other.id, s.id);
    await req("learn/sessions/" + other.id, { activity: s.current, response: ["photo"] }, "POST", 200, b);
    await req("learn/sessions/" + other.id, { current: items.at(-1).id }, "PUT", 200, b);
    for (const [skill, route] of Object.entries({
      writing: "writing/questions?ready=true",
      speaking: "speaking/questions?part=1&ready=true",
      listening: "listening/exercises",
      reading: "reading/tests",
    })) {
      const choices = await req(route);
      const item = skill === "listening" ? choices.find((x) => x.page === 11) : choices[0];
      const practice = await req("practice", { skill, selection: [{ id: item.id }] });
      if (["writing", "speaking"].includes(skill))
        await req("practice/" + practice.id + "/submit", {
          kind: "written",
          responses: ["A local test response."],
        });
      await req("practice/" + practice.id, null, "GET", 404, b);
      const link = { activity: items.find((x) => x.practice === skill).id, practiceId: practice.id };
      await req("learn/sessions/" + other.id, link, "PUT", 404, b);
      const pagePath="textbooks/field-guide/practices";
      const pageLink={practiceId:practice.id,page:2,asset:pdf};
      await req(pagePath,pageLink,"PUT",404,b);
      await req(pagePath,{...pageLink,page:99},"PUT",404,a);
      await req(pagePath,pageLink,"PUT",200,a);
      const twice=await req(pagePath,pageLink,"PUT",200,a);
      assert.equal(twice.filter(x=>x.practiceId===practice.id).length,1);
      assert.deepEqual(await req(pagePath+"?page=2&asset="+pdf,null,"GET",200,b),[]);
      await req(pagePath,pageLink,"DELETE",404,b);
      assert.deepEqual(await req(pagePath,pageLink,"DELETE",200,a),[]);
      const result = await req(path, link, "PUT");
      assert.ok(
        result.links.some((l) => l.practiceId === practice.id && l.skill === skill && !l.assessmentId),
      );
    }
    const [word] = await req("vocabulary?status=exact_match");
    await req("vocabulary/" + word.id + "/learn", { sense: word.sense_id });
    assert.equal((await req("vocabulary/reviews/due")).length, 1);
    assert.equal((await req("vocabulary/reviews/due", null, "GET", 200, b)).length, 0);
  }
  let last;
  for (const item of items) {
    const response = item.answers
      ? ["matching", "ordering", "multiple"].includes(item.kind)
        ? item.answers
        : item.answers.slice(0, 1)
      : ["My independent response."];
    last = await req(path, { activity: item.id, response }, "POST", 200, a, "submit");
    assert.equal(last.attempts.at(-1).correct, item.answers ? true : null);
  }
  assert.equal(last.attempts.length, items.length + Number(id === "foundation"));
  assert.equal(last.finished, true);
  assert.deepEqual(last.due, []);
  assert.deepEqual(last.drafts, {});
  assert.ok(
    (await req("learn", null, "GET", 200, a, "progress")).sessions.find((r) => r.id === s.id).finished,
  );
}
const solo = (await req("learn", null, "GET", 200, b)).sessions;
assert.equal(solo.length, 1);
assert.equal(solo[0].finished, false);
assert.deepEqual(
  solo[0].attempts.map((x) => x.response),
  [["photo"]],
);
assert.deepEqual(solo[0].links, []);
assert.deepEqual((await req("learn", null, "GET", 200, late)).sessions, []);
console.log("Separate attempts, book positions, bookmarks, practice links and FSRS due queues passed");
const metrics = Object.fromEntries(
  Object.entries(times).map(([k, v]) => [
    k,
    {
      count: v.length,
      meanMs: Math.round(v.reduce((a, b) => a + b, 0) / v.length),
      maxMs: Math.ceil(Math.max(...v)),
    },
  ]),
);
writeFileSync("reports/workbook-latency.json", JSON.stringify(metrics, null, 2));
console.log("Workbook isolation, media, practice and completion passed", metrics);
