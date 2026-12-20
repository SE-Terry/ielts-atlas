"use client";
/** Phase 7 study plan: queries and mutations for /api/v1/learning/*. */
import { learning as L } from "@atlas/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export const learningKeys = {
  profile: ["learning", "profile"] as const,
  plan: ["learning", "plan"] as const,
  evidence: ["learning", "evidence"] as const,
  diagnostics: ["learning", "diagnostics"] as const,
  review: (start?: string) => ["learning", "review", start ?? "current"] as const,
  readiness: ["learning", "readiness"] as const,
};

export const useLearningProfile = () =>
  useQuery({ queryKey: learningKeys.profile, queryFn: () => api<L.LearningProfile>("learning/profile", { schema: L.learningProfile }) });

export const usePlan = (enabled = true) =>
  useQuery({ queryKey: learningKeys.plan, queryFn: () => api<L.LearningPlan>("learning/plan", { schema: L.learningPlan }), enabled, staleTime: 30_000 });

export const useEvidence = () =>
  useQuery({ queryKey: learningKeys.evidence, queryFn: () => api<L.Evidence>("learning/evidence", { schema: L.evidence }), staleTime: 60_000 });

export const useDiagnostics = () =>
  useQuery({ queryKey: learningKeys.diagnostics, queryFn: () => api<L.Diagnostics>("learning/diagnostics", { schema: L.diagnostics }) });

export const useWeeklyReview = (start?: string) =>
  useQuery({
    queryKey: learningKeys.review(start),
    queryFn: () => api<L.WeeklyReview>(`learning/review${start ? `?start=${start}` : ""}`, { schema: L.weeklyReview }),
  });

export const useReadiness = () =>
  useQuery({ queryKey: learningKeys.readiness, queryFn: () => api<L.Readiness>("learning/readiness", { schema: L.readiness }) });

/** Anything that changes the plan invalidates every learning view and the Overview's inputs. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: ["learning"] });
    client.invalidateQueries({ queryKey: ["me"] });
  };
}

export function useSaveLearningProfile() {
  const refresh = useRefresh();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: L.LearningProfileUpdate) => api<L.LearningProfile>("learning/profile", { method: "PUT", body, schema: L.learningProfile }),
    onSuccess: (profile) => {
      client.setQueryData(learningKeys.profile, profile);
      refresh();
    },
  });
}

export function usePlanRequest() {
  const refresh = useRefresh();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { reason?: string; paused?: boolean }) => api<L.LearningPlan>("learning/plan", { method: "POST", body, schema: L.learningPlan }),
    onSuccess: (plan) => {
      client.setQueryData(learningKeys.plan, plan);
      refresh();
    },
  });
}

export type ActivityAction = { action: "start" | "complete" | "skip" | "defer" | "replace" | "restore" } | { action: "reschedule"; day: string };
export function useActivityAction() {
  const refresh = useRefresh();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ActivityAction & { id: string }) =>
      api<{ activity: L.PlannedActivity; href: string | null; plan: L.LearningPlan }>(`learning/activities/${id}`, { method: "POST", body, schema: L.activityResult }),
    onSuccess: (result) => {
      client.setQueryData(learningKeys.plan, result.plan);
      refresh();
    },
  });
}

export function useAddActivity() {
  const refresh = useRefresh();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { day: string; kind: L.PlannedActivity["kind"] }) => api<L.LearningPlan>("learning/activities", { method: "POST", body, schema: L.learningPlan }),
    onSuccess: (plan) => {
      client.setQueryData(learningKeys.plan, plan);
      refresh();
    },
  });
}

export function useStartDiagnostic() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: { skill: L.ExamSkill; reuse?: string }) => api<L.DiagnosticResult>("learning/diagnostics", { method: "POST", body, schema: L.diagnosticResult }),
    onSuccess: refresh,
  });
}
