import type { ExamDetail } from "../../../../packages/contracts/exams";
import type { LearningPlan, PlannedActivity } from "../../../../packages/contracts/learning";
import { detail } from "../exams/service";
import { planView } from "../learning/routes";

export type ActivityRow = PlannedActivity;
/** Existing services the contexts read from: nothing about exams or plans is worked out twice. */
export type Reads = { exam: (owner: string, id: string) => Promise<ExamDetail>; plan: (owner: string, v: string) => Promise<LearningPlan> };
export const reads: Reads = { exam: detail as Reads["exam"], plan: planView };
