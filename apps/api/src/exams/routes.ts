/** Phase 8 learner routes. Every one is scoped to the signed-in owner. */
import { z } from "zod";
import * as c from "../../../../packages/contracts";
import * as E from "../../../../packages/contracts/exams";
import { route } from "../routes";
import { capacity } from "./capacity";
import { requestAssessment, waitingAnswers } from "./results";
import { modes } from "./modes";
import { createExam, detail, endExam, listExams, saveDraft, startComponent, submitComponent } from "./service";

const { empty, sessionId } = c;
const component = sessionId.extend({ position: z.coerce.number().int().min(0).max(3) });

route("GET", "exams/modes", empty, empty, E.examCatalogue, async ({ owner, v }) => ({ ...(await modes(v)), capacity: await capacity(owner) }));
route("GET", "exams/waiting", empty, empty, E.waitingAnswer.array(), ({ owner }) => waitingAnswers(owner));
route("GET", "exams", empty, c.page, E.examSummary.array(), ({ owner, q }) => listExams(owner, q.limit, q.offset));
route("POST", "exams", empty, E.examCreate, E.examDetail, async ({ owner, v, q }) => detail(owner, await createExam(owner, v, q)));
route("GET", "exams/:id", sessionId, empty, E.examDetail, ({ owner, p }) => detail(owner, p.id));
route("POST", "exams/:id/sections/:position/start", component, empty, E.examDetail, async ({ owner, p }) => {
  await startComponent(owner, p.id, p.position);
  return detail(owner, p.id);
});
route("PUT", "exams/:id/sections/:position/draft", component, E.examDraft, E.examSaved, ({ owner, p, q }) => saveDraft(owner, p.id, p.position, q));
route("POST", "exams/:id/sections/:position/submit", component, z.strictObject({ payload: c.submission.nullable() }), E.examDetail, async ({ owner, p, q }) => {
  await submitComponent(owner, p.id, p.position, q.payload);
  return detail(owner, p.id);
});
route("POST", "exams/:id/end", sessionId, empty, E.examDetail, async ({ owner, p }) => {
  await endExam(owner, p.id);
  return detail(owner, p.id);
});
route("POST", "exams/:id/assess", sessionId, E.examAssess, E.examDetail, async ({ owner, p, q }) => {
  await requestAssessment(owner, p.id, q.partly);
  return detail(owner, p.id);
});
