import { type Course, type LearnState, learnState, type Workbook, workbook } from "@atlas/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export const learnKey = ["learn"];

export function useCourses() {
  return useQuery({
    queryKey: learnKey,
    staleTime: 0,
    queryFn: ({ signal }) => api<LearnState>("learn", { signal, schema: learnState }),
  });
}

export function outline(course: Course) {
  return course.units.flatMap((unit, i) =>
    unit.lessons.flatMap((lesson, j) =>
      lesson.activities.map((activity) => ({
        unit,
        lesson,
        activity,
        unitNumber: i + 1,
        lessonNumber: j + 1,
      })),
    ),
  );
}

export function courseFor(state: LearnState, session: Workbook) {
  return state.courses.find((c) => c.id === session.course && c.version === session.version);
}

export const coursePath = (course: Course) => `/courses/${course.id}?version=${course.version}`;
export const sessionPath = (session: Workbook) => `/workbook/${session.id}`;

type Change =
  | { action: "enroll"; course: string; version: number }
  | {
      action: "update";
      active?: boolean;
      current?: string;
      activity?: string;
      response?: string[];
      practiceId?: string;
    }
  | { action: "submit"; activity: string; response: string[] };

export function useWorkbookChange(id?: string) {
  const client = useQueryClient();
  return useMutation({
    // Keep late autosaves from overtaking a submission or navigation.
    scope: { id: `workbook-${id}` },
    mutationFn: async ({ action, ...body }: Change) => {
      await client.cancelQueries({ queryKey: learnKey });
      return api<Workbook>(action === "enroll" ? "learn/enroll" : `learn/sessions/${id}`, {
        method: action === "update" ? "PUT" : "POST",
        body,
        schema: workbook,
      });
    },
    onSuccess: (session) => {
      client.setQueryData<LearnState>(
        learnKey,
        (state) =>
          state && {
            ...state,
            sessions: [session, ...state.sessions.filter((s) => s.id !== session.id)],
          },
      );
    },
  });
}

export function attemptStats(attempts: Workbook["attempts"]) {
  const graded = attempts.filter((a) => a.correct !== null);
  return {
    graded: graded.length,
    correct: graded.filter((a) => a.correct).length,
    self: attempts.length - graded.length,
  };
}

export function draftKey(session: Workbook, activity: string) {
  const count = session.attempts.filter((a) => a.activity === activity).length;
  return `workbook:${session.id}:${activity}:${count}`;
}
