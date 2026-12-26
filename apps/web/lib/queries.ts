"use client";
import * as c from "@atlas/contracts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { api, qs } from "./api";
import { vietnameseOf } from "./words";

type Params = Record<string, string | number | boolean | undefined | null>;

// Catalogue -----------------------------------------------------------------
export const useOverview = () =>
  useQuery({ queryKey: ["overview"], queryFn: () => api<c.Overview>("catalog/overview", { schema: c.overview }), staleTime: 5 * 60_000 });
export const useCoverage = () =>
  useQuery({ queryKey: ["coverage"], queryFn: () => api<c.Coverage>("catalog/coverage", { schema: c.coverage }), staleTime: 5 * 60_000 });
export const useSources = () =>
  useQuery({ queryKey: ["sources"], queryFn: () => api<c.Source[]>("catalog/sources?limit=100", { schema: c.source.array() }), staleTime: Infinity });
export const useList = (path: "catalog/themes" | "catalog/question-types" | "vocabulary/topics" | "vocabulary/levels") =>
  useQuery({
    queryKey: ["list", path],
    queryFn: async () => {
      const all: string[] = [];
      for (let offset = 0; ; offset += 100) {
        const page = await api<string[]>(`${path}${qs({ limit: 100, offset })}`, { schema: c.strings });
        all.push(...page);
        if (page.length < 100 || offset > 2000) return all;
      }
    },
    staleTime: Infinity,
  });

export const useQuestions = (skill: "writing" | "speaking", params: Params, enabled = true) =>
  useQuery({
    queryKey: ["questions", skill, params],
    queryFn: ({ signal }) => api<c.Prompt[]>(`${skill}/questions${qs(params)}`, { schema: c.prompt.array(), signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
export const useQuestion = (skill: "writing" | "speaking", id: string | undefined) =>
  useQuery({
    queryKey: ["question", skill, id],
    queryFn: () => api<c.PromptDetail>(`${skill}/questions/${id}`, { schema: c.promptDetail }),
    enabled: !!id,
    staleTime: 10 * 60_000,
  });
export const useSamples = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ["samples", id],
    queryFn: () => api<c.Script[]>(`writing/questions/${id}/sample-answers?limit=20`, { schema: c.script.array() }),
    enabled,
  });
export const useSpeakingTopics = (params: Params) =>
  useQuery({
    queryKey: ["speaking-topics", params],
    queryFn: () => api<c.SpeakingTopic[]>(`speaking/topics${qs(params)}`, { schema: c.speakingTopic.array() }),
    placeholderData: keepPreviousData,
  });

export const usePapers = () =>
  useQuery({ queryKey: ["papers"], queryFn: () => api<c.Paper[]>("reading/tests?limit=100", { schema: c.paper.array() }), staleTime: 10 * 60_000 });
export const usePaper = (id: string) =>
  useQuery({ queryKey: ["paper", id], queryFn: () => api<c.PaperDetail>(`reading/tests/${id}`, { schema: c.paperDetail }), staleTime: 10 * 60_000 });
export const usePassages = () =>
  useQuery({ queryKey: ["passages"], queryFn: () => api<c.Section[]>("reading/passages?limit=100", { schema: c.section.array() }), staleTime: 10 * 60_000 });
export const usePassage = (id: string) =>
  useQuery({ queryKey: ["passage", id], queryFn: () => api<c.PracticeSection>(`reading/passages/${id}`, { schema: c.sectionDetail }), staleTime: 10 * 60_000 });
export const useExercises = () =>
  useQuery({ queryKey: ["exercises"], queryFn: () => api<c.Section[]>("listening/exercises?limit=100", { schema: c.section.array() }), staleTime: 10 * 60_000 });
export const useExercise = (id: string) =>
  useQuery({ queryKey: ["exercise", id], queryFn: () => api<c.PracticeSection>(`listening/exercises/${id}`, { schema: c.sectionDetail }), staleTime: 10 * 60_000 });
export const useAsset = (id: string | null | undefined) =>
  useQuery({ queryKey: ["asset", id], queryFn: () => api<c.Asset>(`assets/${id}`, { schema: c.asset }), enabled: !!id, staleTime: Infinity, retry: false });

// Vocabulary and dictionary -------------------------------------------------
export const useVocabulary = (params: Params) =>
  useQuery({
    queryKey: ["vocabulary", params],
    queryFn: ({ signal }) => api<c.VocabularyEntry[]>(`vocabulary${qs(params)}`, { schema: c.vocabulary.array(), signal }),
    placeholderData: keepPreviousData,
  });
export const useEntry = (id: string | undefined) =>
  useQuery({ queryKey: ["entry", id], queryFn: () => api<c.VocabularyDetail>(`vocabulary/${id}`, { schema: c.vocabularyDetail }), enabled: !!id, staleTime: 10 * 60_000 });
export const useEntrySenses = (id: string | undefined) =>
  useQuery({ queryKey: ["entry-senses", id], queryFn: () => api<c.DictionarySense[]>(`vocabulary/${id}/senses?limit=50`, { schema: c.sense.array() }), enabled: !!id, staleTime: 10 * 60_000 });
export const useWordUsage = (id: string | undefined) =>
  useQuery({ queryKey: ["word-usage", id], queryFn: () => api<z.infer<typeof c.vocabularyUsage>>(`vocabulary/${id}/usage`, { schema: c.vocabularyUsage }), enabled: !!id, staleTime: 10 * 60_000 });
export const useDictionary = (q: string, offset: number) =>
  useQuery({
    queryKey: ["dictionary", q, offset],
    queryFn: ({ signal }) => api<c.DictionarySense[]>(`dictionary/search${qs({ q, offset, limit: 20 })}`, { schema: c.sense.array(), signal }),
    enabled: q.trim().length > 0,
    placeholderData: keepPreviousData,
  });
export const useSense = (id: string) =>
  useQuery({ queryKey: ["sense", id], queryFn: () => api<c.DictionarySense>(`dictionary/senses/${id}`, { schema: c.sense }), staleTime: Infinity, enabled: !!id });

// Library ---------------------------------------------------------------------
export const useResources = () =>
  useQuery({ queryKey: ["resources"], queryFn: () => api<c.Resource[]>("assessment/resources?limit=100", { schema: c.resource.omit({ body: true }).array() }), staleTime: 10 * 60_000 });
export const useResource = (id: string) =>
  useQuery({ queryKey: ["resource", id], queryFn: () => api<c.Resource>(`assessment/resources/${id}`, { schema: c.resource }), staleTime: 10 * 60_000 });
export const useScripts = () =>
  useQuery({ queryKey: ["scripts"], queryFn: () => api<c.Script[]>("assessment/exemplars?limit=100", { schema: c.script.array() }), staleTime: 10 * 60_000 });
export const useScript = (id: string) =>
  useQuery({ queryKey: ["script", id], queryFn: () => api<c.Script>(`assessment/exemplars/${id}`, { schema: c.script }), staleTime: 10 * 60_000 });
export const usePhrases = (offset: number) =>
  useQuery({ queryKey: ["phrases", offset], queryFn: () => api<c.Phrase[]>(`phrases${qs({ limit: 100, offset })}`, { schema: c.phrase.array() }), placeholderData: keepPreviousData, staleTime: 10 * 60_000 });
export const useSupplements = () =>
  useQuery({ queryKey: ["supplements"], queryFn: () => api<c.Supplement[]>("supplements?limit=100", { schema: c.supplement.array() }), staleTime: 10 * 60_000 });

// Learner -----------------------------------------------------------------------
export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<c.Profile>("me", { schema: c.profile }), staleTime: 60_000 });
export function useSavePreferences() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (p: c.Preferences) => api<c.Preferences>("me/preferences", { method: "PUT", body: p, schema: c.preferences }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["me"] }),
  });
}

export const useBookmarks = (kind?: string) =>
  useQuery({
    queryKey: ["bookmarks", kind ?? "all"],
    queryFn: async () => {
      const all: c.Bookmark[] = [];
      for (let offset = 0; ; offset += 100) {
        const page = await api<c.Bookmark[]>(`bookmarks${qs({ kind, limit: 100, offset })}`, { schema: c.bookmark.array() });
        all.push(...page);
        if (page.length < 100 || offset > 5000) return all;
      }
    },
  });
export function useToggleBookmark() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) =>
      saved
        ? api(`bookmarks/${id}`, { method: "DELETE" })
        : api("bookmarks", { method: "POST", body: { id }, schema: c.byId }),
    onMutate: async ({ id, saved }) => {
      await client.cancelQueries({ queryKey: ["bookmarks"] });
      const previous = client.getQueryData<c.Bookmark[]>(["bookmarks", "all"]);
      if (previous)
        client.setQueryData<c.Bookmark[]>(
          ["bookmarks", "all"],
          saved ? previous.filter((b) => b.id !== id) : [{ id, kind: "", created: new Date().toISOString(), active: true }, ...previous],
        );
      return { previous };
    },
    onError: (_e, _v, context) => {
      if (context?.previous) client.setQueryData(["bookmarks", "all"], context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["bookmarks"] }),
  });
}

export const useHistory = (skill?: c.Skill, offset = 0, limit = 20) =>
  useQuery({
    queryKey: ["history", skill ?? "all", offset, limit],
    queryFn: () => api<c.Practice[]>(`practice${qs({ skill, offset, limit })}`, { schema: c.practice.array() }),
    placeholderData: keepPreviousData,
  });
export const useSession = (id: string) =>
  useQuery({
    queryKey: ["session", id],
    queryFn: () => api<c.PracticeDetail>(`practice/${id}`, { schema: c.practiceDetail }),
    refetchOnWindowFocus: false,
  });
export function useStartSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: z.input<typeof c.start>) => api<c.Practice>("practice", { method: "POST", body, schema: c.practice }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["history"] }),
  });
}

export const useSkillProgress = () =>
  useQuery({ queryKey: ["progress", "skills"], queryFn: () => api<c.SkillProgress>("progress/skills", { schema: c.skillProgress }) });
export const useVocabularyProgress = () =>
  useQuery({ queryKey: ["progress", "vocabulary"], queryFn: () => api<c.VocabularyProgress>("progress/vocabulary", { schema: c.vocabularyProgress }) });
export const useDue = () =>
  useQuery({ queryKey: ["cards", "due"], queryFn: () => api<c.Card[]>("vocabulary/reviews/due?limit=100", { schema: c.card.array() }) });
export const useCollection = (offset = 0) =>
  useQuery({
    queryKey: ["cards", "collection", offset],
    queryFn: () => api<c.Card[]>(`vocabulary/reviews/collection${qs({ limit: 100, offset })}`, { schema: c.card.array() }),
    placeholderData: keepPreviousData,
  });
export const useReviewHistory = (limit = 50) =>
  useQuery({ queryKey: ["cards", "history", limit], queryFn: () => api<c.ReviewHistory>(`vocabulary/reviews/history${qs({ limit })}`, { schema: c.reviewHistory }) });
export function useLearn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; sense?: string; notes?: string }) =>
      api<c.Card>(`vocabulary/${id}/learn`, { method: "POST", body, schema: c.card }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["cards"] });
      client.invalidateQueries({ queryKey: ["progress"] });
    },
  });
}
/** Words of the learner's own. A card or a word that changed is in the lists of cards. */
function useOwnWord<In, Out>(send: (input: In) => Promise<Out>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["cards"] });
      client.invalidateQueries({ queryKey: ["progress"] });
    },
  });
}
export const useAddWord = () => useOwnWord((body: c.OwnWordInput) => api<c.Card>("vocabulary/own", { method: "POST", body, schema: c.card }));
export const useChangeWord = () => useOwnWord(({ id, ...body }: c.OwnWordInput & { id: string }) => api<c.OwnWord>(`vocabulary/own/${id}`, { method: "PUT", body, schema: c.ownWord }));
export const useDeleteWord = () => useOwnWord((id: string) => api(`vocabulary/own/${id}`, { method: "DELETE", schema: c.byId }));
export function useSuspend() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<c.Card>(`vocabulary/${id}/suspend`, { method: "POST", body: {}, schema: c.card }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["cards"] }),
  });
}

/** Every card in the learner's deck, all pages. Small: one row per word studied. */
export const useDeck = () =>
  useQuery({
    queryKey: ["cards", "deck"],
    queryFn: async () => {
      const all: c.Card[] = [];
      for (let offset = 0; ; offset += 100) {
        const page = await api<c.Card[]>(`vocabulary/reviews/collection${qs({ limit: 100, offset })}`, { schema: c.card.array() });
        all.push(...page);
        if (page.length < 100 || offset > 20000) return all;
      }
    },
  });
export function useReview() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, grade, expectedReviews }: { id: string; grade: 1 | 2 | 3 | 4; expectedReviews: number }) =>
      api<c.Card>(`vocabulary/${id}/review`, { method: "POST", body: { grade, expectedReviews }, schema: c.card }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["progress"] });
      client.invalidateQueries({ queryKey: ["cards", "deck"] });
      client.invalidateQueries({ queryKey: ["cards", "history"] });
    },
  });
}

// AI assessment (Phase 5) ------------------------------------------------------------
const OPEN = ["queued", "preparing", "evaluating", "reconciling", "finalizing", "retry_scheduled"];
export const isOpenAssessment = (status: string) => OPEN.includes(status);

export const useAIPreferences = () =>
  useQuery({ queryKey: ["ai", "preferences"], queryFn: () => api<c.AIPreferences>("me/ai", { schema: c.aiPreferences }) });
export function useSaveAIPreferences() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { mode: "dual" | "local" | "cloud"; cloudConsent: boolean }) =>
      api<c.AIPreferences>("me/ai", { method: "PUT", body, schema: c.aiPreferences }),
    onSuccess: (data) => {
      client.setQueryData(["ai", "preferences"], data);
      void client.invalidateQueries({ queryKey: ["tutor", "status"] }); // it says which model answers
    },
  });
}
/** Recording-specific consent to send voice recordings to Google Gemini (separate from the Writing consent). */
export function useSaveAudioConsent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (audioConsent: boolean) => api<c.AIPreferences>("me/ai/audio", { method: "PUT", body: { audioConsent }, schema: c.aiPreferences }),
    onSuccess: (data) => client.setQueryData(["ai", "preferences"], data),
  });
}
export function useStartAssessment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { session: string; ordinal?: number; localOnly?: boolean }) =>
      api<c.AssessmentSummary>("assessments", { method: "POST", body, schema: c.assessmentSummary }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["assessments"] }),
  });
}
export const useAssessments = (open?: boolean) =>
  useQuery({
    queryKey: ["assessments", open ? "open" : "all"],
    queryFn: () => api<c.AssessmentSummary[]>(`assessments${qs({ open: open ? "true" : undefined, limit: 50 })}`, { schema: c.assessmentSummary.array() }),
    refetchInterval: (q) => (q.state.data?.some((a) => isOpenAssessment(a.status)) ? 15_000 : false),
  });
/** Polls while the assessment is in progress; stops once it is finished. */
export const useAssessment = (id: string) =>
  useQuery({
    queryKey: ["assessments", "detail", id],
    queryFn: () => api<c.AssessmentDetail>(`assessments/${id}`, { schema: c.assessmentDetail }),
    refetchInterval: (q) => (q.state.data && isOpenAssessment(q.state.data.status) ? 8_000 : false),
    refetchOnWindowFocus: true,
  });
export const useAssessmentReviews = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ["assessments", "reviews", id],
    queryFn: () => api<c.AssessmentReviews>(`assessments/${id}/reviews`, { schema: c.assessmentReviews }),
    enabled,
  });
export function useAssessmentAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "retry" | "cancel" }) =>
      api<c.AssessmentSummary>(`assessments/${id}/${action}`, { method: "POST", body: {}, schema: c.assessmentSummary }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["assessments"] }),
  });
}
export const useUnreadNotifications = () =>
  useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => api<{ unread: number }>("notifications/unread"),
    refetchInterval: 60_000,
  });
export const useNotifications = () =>
  useQuery({ queryKey: ["notifications", "list"], queryFn: () => api<c.Notification[]>("notifications?limit=50", { schema: c.notification.array() }) });
export function useMarkNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api("notifications/read", { method: "POST", body: {} }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["notifications"] }),
  });
}
export const useRecordings = (session: string, enabled: boolean) =>
  useQuery({
    queryKey: ["recordings", session],
    queryFn: () => api<c.Recording[]>(`recordings${qs({ session })}`, { schema: c.recording.array() }),
    enabled,
  });
export const useTutorConversations = () =>
  useQuery({ queryKey: ["tutor", "list"], queryFn: () => api<c.TutorConversation[]>("tutor/conversations", { schema: c.tutorConversation.array() }) });
/** Polls while an answer is being written; stops when it is done. */
export const useTutorConversation = (id: string | null) =>
  useQuery({
    queryKey: ["tutor", "detail", id],
    queryFn: () => api<c.TutorDetail>(`tutor/conversations/${id}`, { schema: c.tutorDetail }),
    enabled: Boolean(id),
    refetchInterval: (q) => (q.state.data?.pending ? 3_000 : false),
  });
export function useAskTutor() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { conversation?: string; message: string }) => api<c.TutorDetail>("tutor/messages", { method: "POST", body, schema: c.tutorDetail }),
    onSuccess: (data) => {
      client.setQueryData(["tutor", "detail", data.id], data);
      client.invalidateQueries({ queryKey: ["tutor", "list"] });
    },
  });
}
export const useVocabularyEnrichment = (id: string) =>
  useQuery({
    queryKey: ["vocabulary", "enrichment", id],
    queryFn: () => api<c.VocabularyEnrichment | null>(`vocabulary/${id}/enrichment`, { schema: c.vocabularyEnrichment.nullable() }),
  });

// Word look-up ---------------------------------------------------------------
export type WordQuery = { text: string } | { entry: string };
const once = { retry: false, refetchOnWindowFocus: false } as const;
/** What the dictionaries have. Asks only this server. */
export const useLookUp = (query: WordQuery) =>
  useQuery({
    ...once,
    queryKey: ["words", "look-up", query],
    queryFn: () => api<c.WordLookUp>("words/look-up", { method: "POST", body: query, schema: c.wordLookUp }),
    // "Paused" ends with the exam.
    staleTime: (q) => (q.state.data?.state === "paused" ? 0 : 5 * 60_000),
  });
/** A word's meaning at once, and its Vietnamese when it comes. Each answer is kept under its own word, so a late one never shows for another. */
export function useWord(query: WordQuery) {
  const look = useLookUp(query);
  const found = look.data?.state === "found" ? look.data : null;
  const answer = useQuery({
    ...once,
    queryKey: ["words", "vietnamese", query],
    enabled: found?.vietnamese.state === "ask",
    queryFn: () => api<c.WordTranslation>("words/translate", { method: "POST", body: query, schema: c.wordTranslation }),
    staleTime: (q) => (q.state.data?.state === "ready" ? Infinity : 30_000),
  });
  return { look, vietnamese: found ? vietnameseOf(found, answer.data, answer.isError) : null };
}
export const useWordSettings = () => useQuery({ queryKey: ["word-settings"], queryFn: () => api<c.WordSettings>("words/settings", { schema: c.wordSettings }) });
export function useSaveWordSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (s: c.WordSettings) => api<c.WordSettings>("words/settings", { method: "PUT", body: s, schema: c.wordSettings }),
    onSuccess: (s) => {
      client.setQueryData(["word-settings"], s);
      client.removeQueries({ queryKey: ["words"] });
    },
  });
}
