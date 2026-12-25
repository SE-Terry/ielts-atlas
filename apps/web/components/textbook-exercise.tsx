"use client";
import {
  type TextbookExerciseDetail,
  textbookExerciseDetail,
  type TextbookIntelligence,
  textbookIntelligence,
} from "@atlas/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Headphones,
  Mic,
  RotateCcw,
  Square,
  Volume2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, messageOf, qs } from "@/lib/api";
import { Plate } from "./plate";
import { AudioPlayer } from "./practice/audio";
import {
  Button,
  cx,
  Failure,
  Input,
  Label,
  LinkButton,
  Notice,
  PageHeader,
  RowsSkeleton,
  SectionTitle,
  Select,
  Tag,
} from "./ui";

/** Word endings such as "-ed" stay on one line. */
const noBreakHyphens = (text: string) => text.replace(/(^|\s)-(?=\w)/g, "$1\u2011");

const RELEVANCE_LABEL: Record<string, string> = {
  academic_specific: "Academic IELTS",
  shared_ielts: "Shared IELTS",
  general_foundation: "Language Foundation",
  general_training_specific: "General Training",
};

type ItemSpec = { id: string; prompt: string; options?: string[] };

/**
 * Local microphone practice widget for pronunciation listen-and-repeat self-review.
 * Reuses browser MediaRecorder / getUserMedia and preserves the exact experimental
 * mobile recording notice from apps/web/components/ai/recorder.tsx.
 * Never submits speech-to-text as an authoritative pronunciation score.
 */
function LocalPronunciationRecorder() {
  const [status, setStatus] = useState<"idle" | "unsupported" | "denied" | "recording" | "recorded">("idle");
  const [reason, setReason] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [mobile, setMobile] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setMobile(
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)),
    );
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setStatus("unsupported");
      setReason(
        "This browser cannot record audio. Practise aloud and use written self-review notes instead, or try a current version of Chrome, Edge, Firefox or Safari.",
      );
    }
    return () => {
      for (const t of streamRef.current?.getTracks() ?? []) t.stop();
    };
  }, []);

  useEffect(() => {
    if (status !== "recording") return;
    const id = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedRef.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= 90) recorderRef.current?.stop();
    }, 250);
    return () => clearInterval(id);
  }, [status]);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
      chunksRef.current = [];
      startedRef.current = Date.now();
      setSeconds(0);
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        for (const t of stream.getTracks()) t.stop();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (url) URL.revokeObjectURL(url);
        setUrl(URL.createObjectURL(blob));
        setStatus("recorded");
      };
      recorderRef.current = rec;
      rec.start(500);
      setStatus("recording");
    } catch {
      setStatus("denied");
      setReason("Microphone access was unavailable or denied. Allow microphone access or practise aloud with self-review notes.");
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-rule bg-surface-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-ink">Listen-and-repeat practice recorder</p>
        <Tag tone="plain">Guided self-review only</Tag>
      </div>
      <p className="text-xs text-ink-muted">
        Record locally in your browser to compare your stress, rhythm and clarity against the model audio.
        Speech-to-text is never treated as an official pronunciation score.
      </p>
      {(status === "unsupported" || status === "denied") && <p className="text-sm text-ink-muted">{reason}</p>}
      {(status === "idle" || status === "denied") && (
        <Button type="button" onClick={start}>
          <Mic aria-hidden className="size-4" /> Record practice clip
        </Button>
      )}
      {mobile && status === "idle" && (
        <p className="max-w-prose text-xs text-ink-muted">
          Recording on phones and tablets is experimental: it has not been tried on every device. If it does not work, use a computer or write notes instead. Keep this page open while recording.
        </p>
      )}
      {status === "recording" && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-warn">
            <span aria-hidden className="size-2.5 rounded-full bg-speaking-ink motion-safe:animate-pulse" />
            Recording · {seconds}s / 90s
          </span>
          <Button type="button" variant="primary" onClick={() => recorderRef.current?.stop()}>
            <Square aria-hidden className="size-4" /> Stop
          </Button>
        </div>
      )}
      {status === "recorded" && url && (
        <div className="space-y-2">
          {/* biome-ignore lint/a11y/useMediaCaption: learner's own local pronunciation practice recording */}
          <audio controls src={url} className="w-full" />
          <Button type="button" variant="quiet" size="sm" onClick={() => setStatus("idle")}>
            <RotateCcw aria-hidden className="size-4" /> Record again
          </Button>
        </div>
      )}
    </div>
  );
}

export function TextbookExerciseWorkspace({ bookId, exerciseId }: { bookId: string; exerciseId: string }) {
  const client = useQueryClient();
  const detailKey = ["textbook-exercise", bookId, exerciseId];
  const intelKey = ["textbook-intelligence", bookId];

  const detail = useQuery({
    queryKey: detailKey,
    staleTime: 0,
    queryFn: ({ signal }) =>
      api<TextbookExerciseDetail>(`textbooks/${bookId}/exercises/${exerciseId}`, {
        signal,
        schema: textbookExerciseDetail,
      }),
  });

  const intel = useQuery({
    queryKey: intelKey,
    queryFn: ({ signal }) =>
      api<TextbookIntelligence>(`textbooks/${bookId}/intelligence`, {
        signal,
        schema: textbookIntelligence,
      }),
  });

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [hydrated, setHydrated] = useState(false);
  const [draftStatus, setDraftStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [showSourcePage, setShowSourcePage] = useState<number | null>(null);

  useEffect(() => {
    if (!detail.data || hydrated) return;
    if (detail.data.draft) setAnswers(detail.data.draft);
    const content = detail.data.content as { visualPage?: number };
    if (typeof content.visualPage === "number") setShowSourcePage(content.visualPage);
    setHydrated(true);
  }, [detail.data, hydrated]);

  const saveDraft = useMutation({
    mutationFn: (response: Record<string, string>) =>
      api<TextbookExerciseDetail>(`textbooks/${bookId}/exercises/${exerciseId}/draft`, {
        method: "PUT",
        body: { response },
        schema: textbookExerciseDetail,
      }),
    onSuccess: (updated) => {
      client.setQueryData(detailKey, updated);
      setDraftStatus("saved");
    },
    onError: () => setDraftStatus("error"),
  });

  const submit = useMutation({
    mutationFn: (response: Record<string, string>) =>
      api<TextbookExerciseDetail>(`textbooks/${bookId}/exercises/${exerciseId}/submit`, {
        method: "POST",
        body: { response },
        schema: textbookExerciseDetail,
      }),
    onSuccess: (updated) => {
      client.setQueryData(detailKey, updated);
      client.invalidateQueries({ queryKey: intelKey });
      setDraftStatus("idle");
    },
  });

  if (detail.error) {
    return (
      <Failure
        title="Exercise unavailable"
        message={messageOf(detail.error)}
        retry={() => detail.refetch()}
      />
    );
  }
  if (!detail.data) return <RowsSkeleton rows={5} />;

  const ex = detail.data;
  const content = ex.content as {
    items?: ItemSpec[];
    wordLimit?: string;
    example?: string;
    grammarNote?: string;
    meanings?: string[];
    answerKeyList?: string[];
    wordBankAdjectives?: string[];
    wordBankAdverbs?: string[];
    visualPage?: number;
    referencePages?: number[];
    minWords?: number;
    checklist?: string[];
    targetWords?: string[];
    sentences?: string[];
    selfReviewCriteria?: string[];
    allowRecording?: boolean;
    vocabularyLinks?: string[];
    relatedPracticeSkill?: string;
  };

  const unitExercises = (intel.data?.exercises ?? []).filter((e) => e.unitKey === ex.unitKey);
  const currentIdx = unitExercises.findIndex((e) => e.id === ex.id);
  const nextEx = currentIdx >= 0 ? unitExercises[currentIdx + 1] : undefined;
  const prevEx = currentIdx > 0 ? unitExercises[currentIdx - 1] : undefined;
  const latestAttempt = ex.attempts.at(-1);
  const feedbackItems = (latestAttempt?.feedback as {
    items?: Record<string, { submitted: string; correct: boolean; accepted: string[]; explanation: string }>;
    guidance?: string;
    source?: string;
  })?.items;
  const feedbackGuidance = (latestAttempt?.feedback as { guidance?: string })?.guidance;

  const isSubjective = ex.interactiveMode !== "objective";
  const wordCount = (answers.response ?? "").trim().split(/\s+/).filter(Boolean).length;
  const readerReturnUrl = `/textbooks/${bookId}/reader?asset=${ex.asset}&page=${ex.pageStart}`;

  function setField(key: string, val: string) {
    const next = { ...answers, [key]: val };
    setAnswers(next);
    setDraftStatus("idle");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: readerReturnUrl, label: `Return to page ${ex.pageStart} in reader` }}
        title={<span>{noBreakHyphens(ex.title)}</span>}
        lede={`${ex.edition} · Exercise ${ex.exerciseNumber} · PDF p.${ex.pageStart}${ex.pageEnd !== ex.pageStart ? `–${ex.pageEnd}` : ""}${ex.printedPages.length ? ` (Printed p.${ex.printedPages[0]})` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href={readerReturnUrl}>
              <BookOpen aria-hidden className="size-4" /> Source page {ex.pageStart}
            </LinkButton>
            <LinkButton href={`/textbooks/${bookId}`}>Unit overview</LinkButton>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Tag tone="accent">{RELEVANCE_LABEL[ex.academicRelevance] ?? ex.academicRelevance}</Tag>
        <Tag tone="plain">{ex.skill}</Tag>
        {ex.cefrLevel && <Tag tone="plain">CEFR {ex.cefrLevel}</Tag>}
        <Tag tone="ready">
          {ex.interactiveMode === "objective"
            ? "Checked answers"
            : ex.interactiveMode === "pronunciation_self_review"
              ? "Pronunciation self-review"
              : "Guided practice, not scored"}
        </Tag>
        <span className="text-xs text-ink-muted tabular-nums">About {ex.estimatedMinutes} min</span>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {/* Instructions & Learning Objective */}
          <section data-tour="exercise-goal" className="rounded-2xl border border-rule bg-surface p-5 shadow-1">
            <p className="text-sm text-ink-muted"><strong className="text-textbook-ink">Learning objective.</strong> {ex.learningObjective}</p>
            <p className="mt-2 font-serif text-[1.0625rem] leading-7 text-ink">{ex.instructions}</p>
            {content.wordLimit && (
              <p className="mt-3 rounded-xl bg-warn-tint px-3 py-2 text-sm font-bold text-warn">
                Word limit: {content.wordLimit}
              </p>
            )}
            {content.example && (
              <p className="mt-3 rounded-xl bg-surface-sunk px-3 py-2 text-sm text-ink-muted">
                <strong>Example:</strong> {content.example}
              </p>
            )}
            {content.grammarNote && (
              <p className="mt-3 rounded-xl bg-primary-tint/60 px-3 py-2 text-sm text-ink">
                <strong>Grammar focus:</strong> {content.grammarNote}
              </p>
            )}
          </section>

          {/* Verified Audio Associations */}
          {ex.audioRefs.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-rule bg-surface p-5 shadow-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
                  <Headphones aria-hidden className="size-4 text-listening-ink" />
                  Verified textbook audio
                </h2>
                <Tag tone="plain">Verified track alignment</Tag>
              </div>
              {ex.audioRefs.map((raw) => {
                const a = raw as {
                  asset: string;
                  title?: string;
                  trackNumber?: string;
                  classification?: string;
                  transcriptProvenance?: string;
                  transcript?: string | null;
                  transcriptHiddenUntilSubmit?: boolean;
                };
                return (
                  <div key={a.asset} className="space-y-2 rounded-xl border border-rule bg-surface-raised p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-ink">{a.title ?? `Track ${a.trackNumber ?? ""}`}</span>
                      <span className="text-xs text-ink-muted">
                        {a.transcriptProvenance === "publisher_verified"
                          ? "Publisher's transcript"
                          : a.transcriptProvenance === "machine_generated"
                            ? "Machine transcript"
                            : "Audio only"}
                      </span>
                    </div>
                    <AudioPlayer asset={a.asset} label={a.title ?? "Textbook audio"} />
                    {a.transcriptHiddenUntilSubmit && (
                      <p className="text-xs text-ink-muted">
                        Transcript is withheld until you submit an attempt so you can practise listening first.
                      </p>
                    )}
                    {a.transcript && (
                      <details className="pt-1">
                        <summary className="cursor-pointer text-sm font-bold text-primary-ink">
                          Show publisher transcript
                        </summary>
                        <p className="mt-2 whitespace-pre-wrap rounded-xl bg-surface-sunk p-3 font-serif text-sm leading-6 text-ink">
                          {a.transcript}
                        </p>
                      </details>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {/* Reference / Visual Source Page Plate */}
          {(content.visualPage || (content.referencePages && content.referencePages.length > 0)) && (
            <section data-tour="exercise-pages" className="space-y-3 rounded-2xl border border-rule bg-surface p-5 shadow-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-ink">Pages from the book</h2>
                <div className="flex flex-wrap gap-2">
                  {(content.referencePages ?? (content.visualPage ? [content.visualPage] : [])).map((pno) => (
                    <Button
                      key={pno}
                      type="button"
                      size="sm"
                      variant={showSourcePage === pno ? "primary" : "secondary"}
                      onClick={() => setShowSourcePage(showSourcePage === pno ? null : pno)}
                    >
                      {showSourcePage === pno ? `Hide page ${pno}` : `View page ${pno}`}
                    </Button>
                  ))}
                </div>
              </div>
              {showSourcePage !== null && (
                <Plate
                  asset={ex.asset}
                  page={showSourcePage}
                  alt={`${ex.title} · Textbook PDF page ${showSourcePage}`}
                  caption={`PDF page ${showSourcePage} · Approved student study page`}
                />
              )}
            </section>
          )}

          {/* Interactive Activity Form */}
          <form
            data-tour="exercise-form"
            className="space-y-5 rounded-2xl border border-rule bg-surface p-5 shadow-1"
            onSubmit={(e) => {
              e.preventDefault();
              submit.mutate(answers);
            }}
          >
            {content.meanings && (
              <div className="rounded-xl bg-surface-sunk p-4 text-sm">
                <p className="mb-2 font-bold text-ink">Options and meanings</p>
                <ul className="space-y-1 text-ink-muted">
                  {content.meanings.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {content.answerKeyList && (
              <div className="rounded-xl bg-surface-sunk p-4 text-sm">
                <p className="mb-2 font-bold text-ink">Answers to choose from</p>
                <ul className="space-y-1.5 text-ink-muted">
                  {content.answerKeyList.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {(content.wordBankAdjectives || content.wordBankAdverbs) && (
              <div className="space-y-2 rounded-xl bg-surface-sunk p-4 text-sm">
                {content.wordBankAdjectives && (
                  <p>
                    <strong>Adjectives:</strong> {content.wordBankAdjectives.join(" · ")}
                  </p>
                )}
                {content.wordBankAdverbs && (
                  <p>
                    <strong>Adverbs:</strong> {content.wordBankAdverbs.join(" · ")}
                  </p>
                )}
              </div>
            )}

            {/* Objective Multi-item Controls */}
            {!isSubjective && content.items && (
              <div className="space-y-4">
                {content.items.map((item) => {
                  const graded = feedbackItems?.[item.id];
                  return (
                    <div
                      key={item.id}
                      className={cx(
                        "rounded-xl border p-4",
                        graded
                          ? graded.correct
                            ? "border-correct/50 bg-correct-tint/40"
                            : "border-wrong/50 bg-wrong-tint/40"
                          : "border-rule bg-surface-raised",
                      )}
                    >
                      <Label htmlFor={`ex-item-${item.id}`}>
                        {/^\s*\d+[a-z]?\s*[.)]/i.test(item.prompt) ? item.prompt : `${item.id}. ${item.prompt}`}
                      </Label>
                      {item.options ? (
                        <Select
                          id={`ex-item-${item.id}`}
                          className="mt-2 w-full"
                          value={answers[item.id] ?? ""}
                          onChange={(e) => setField(item.id, e.target.value)}
                        >
                          <option value="">Choose an answer</option>
                          {item.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Input
                          id={`ex-item-${item.id}`}
                          className="mt-2 w-full"
                          autoComplete="off"
                          placeholder="Type your answer"
                          value={answers[item.id] ?? ""}
                          onChange={(e) => setField(item.id, e.target.value)}
                        />
                      )}
                      {graded && (
                        <div className="mt-2 text-sm">
                          <p className={cx("flex items-center gap-1.5 font-bold", graded.correct ? "text-correct" : "text-wrong")}>
                            {graded.correct ? (
                              <CheckCircle2 aria-hidden className="size-4" />
                            ) : (
                              <XCircle aria-hidden className="size-4" />
                            )}
                            {graded.correct
                              ? "Correct"
                              : `Accepted: ${graded.accepted.join(" / ")}`}
                          </p>
                          <p className="mt-1 text-ink-muted">{graded.explanation}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Guided Subjective Writing / Pronunciation Self-Review */}
            {isSubjective && (
              <div className="space-y-4">
                {content.targetWords && (
                  <div className="rounded-xl bg-surface-sunk p-4">
                    <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink">
                      <Volume2 aria-hidden className="size-4 text-speaking-ink" />
                      Words to stress
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {content.targetWords.map((w) => (
                        <span key={w} className="rounded-md border border-rule bg-surface-raised px-2.5 py-1 text-sm font-bold">
                          {w}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {content.sentences && (
                  <div className="rounded-xl bg-surface-sunk p-4">
                    <p className="mb-2 text-sm font-bold text-ink">Sentences to practise aloud</p>
                    <ul className="space-y-2 font-serif text-base leading-7 text-ink">
                      {content.sentences.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {content.allowRecording && <LocalPronunciationRecorder />}
                {(content.checklist || content.selfReviewCriteria) && (
                  <div className="rounded-xl bg-surface-sunk p-4 text-sm">
                    <p className="mb-2 font-bold text-ink">Self-review checklist</p>
                    <ul className="list-disc space-y-1.5 pl-5 text-ink-muted">
                      {(content.checklist ?? content.selfReviewCriteria ?? []).map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <div className="flex items-baseline justify-between">
                    <Label htmlFor="subjective-response">
                      {ex.interactiveMode === "pronunciation_self_review"
                        ? "Self-review notes (what sounded clear & what to adjust)"
                        : "Your response"}
                    </Label>
                    <span className="text-xs text-ink-muted tabular-nums">
                      {wordCount} {wordCount === 1 ? "word" : "words"}
                      {content.minWords ? ` · target ${content.minWords}+` : ""}
                    </span>
                  </div>
                  <textarea
                    id="subjective-response"
                    rows={ex.interactiveMode === "pronunciation_self_review" ? 4 : 9}
                    maxLength={12000}
                    className="mt-1.5 w-full rounded-2xl border border-rule-strong bg-surface-raised p-3.5 font-serif text-base leading-7 text-ink"
                    placeholder={
                      ex.interactiveMode === "pronunciation_self_review"
                        ? "Note which syllables or content words you stressed clearly and which need another round..."
                        : "Write your response here..."
                    }
                    value={answers.response ?? ""}
                    onChange={(e) => setField("response", e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="submit" variant="primary" busy={submit.isPending}>
                {isSubjective ? "Submit for guided self-review" : "Check answers"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={saveDraft.isPending}
                onClick={() => {
                  setDraftStatus("saving");
                  saveDraft.mutate(answers);
                }}
              >
                Save draft
              </Button>
              {draftStatus === "saved" && (
                <span role="status" className="text-sm font-bold text-correct">
                  Draft saved
                </span>
              )}
              {draftStatus === "error" && (
                <span role="alert" className="text-sm text-wrong">
                  Could not save draft
                </span>
              )}
            </div>
            {submit.error && (
              <p role="alert" className="text-sm text-wrong">
                {messageOf(submit.error)}
              </p>
            )}
          </form>

          {/* Latest Result Banner */}
          {latestAttempt && (
            <section className="space-y-2 rounded-2xl border border-rule bg-surface p-5 shadow-1" role="status">
              <SectionTitle>Latest attempt (#{ex.attempts.length})</SectionTitle>
              {latestAttempt.scoreMax !== null && latestAttempt.scoreRaw !== null ? (
                <p className="text-lg font-extrabold text-ink tabular-nums">
                  Score: {latestAttempt.scoreRaw} / {latestAttempt.scoreMax}{" "}
                  <span className="text-sm font-normal text-ink-muted">
                    ({Math.round((latestAttempt.scoreRaw / Math.max(1, latestAttempt.scoreMax)) * 100)}%)
                  </span>
                </p>
              ) : (
                <p className="text-sm font-bold text-primary-ink">Submitted for guided self-review (unscored)</p>
              )}
              {feedbackGuidance && <p className="text-sm leading-6 text-ink-muted">{feedbackGuidance}</p>}
            </section>
          )}

          {/* Unit Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {prevEx ? (
              <LinkButton href={`/textbooks/${bookId}/exercises/${prevEx.id}`}>
                <ArrowLeft aria-hidden className="size-4" /> Previous: {prevEx.title}
              </LinkButton>
            ) : (
              <LinkButton href={readerReturnUrl}>
                <ArrowLeft aria-hidden className="size-4" /> Back to reader
              </LinkButton>
            )}
            {nextEx && (
              <LinkButton variant="primary" href={`/textbooks/${bookId}/exercises/${nextEx.id}`}>
                Next in unit: {nextEx.title} <ArrowRight aria-hidden className="size-4" />
              </LinkButton>
            )}
          </div>
        </div>

        {/* Contextual Side Rail */}
        <aside className="min-w-0 space-y-5">
          <section data-tour="exercise-attempts" className="space-y-3 rounded-2xl border border-rule bg-surface p-4 shadow-1">
            <h2 className="text-sm font-extrabold text-ink">Attempt history</h2>
            {ex.attempts.length === 0 ? (
              <p className="text-sm text-ink-muted">No attempts yet. Save a draft or submit when ready.</p>
            ) : (
              <ul className="divide-y divide-rule text-sm">
                {ex.attempts.slice(-5).reverse().map((a, i) => (
                  <li key={a.id} className="flex items-center justify-between py-2 tabular-nums">
                    <span>Attempt {ex.attempts.length - i}</span>
                    <span className="font-bold">
                      {a.scoreMax !== null ? `${a.scoreRaw}/${a.scoreMax}` : "Self-review"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {content.vocabularyLinks && content.vocabularyLinks.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-rule bg-surface p-4 shadow-1">
              <h2 className="text-sm font-extrabold text-ink">Related Vocabulary</h2>
              <p className="text-xs text-ink-muted">
                Open a word in Vocabulary to read its meanings and add it to your deck.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {content.vocabularyLinks.map((w) => (
                  <LinkButton key={w} size="sm" href={`/vocabulary${qs({ q: w })}`}>
                    {w}
                  </LinkButton>
                ))}
              </div>
            </section>
          )}

          {content.relatedPracticeSkill && (
            <section className="space-y-2 rounded-2xl border border-rule bg-surface p-4 shadow-1">
              <h2 className="text-sm font-extrabold text-ink">Full {content.relatedPracticeSkill} Practice</h2>
              <p className="text-xs text-ink-muted">
                Reuse the standard Atlas {content.relatedPracticeSkill} workflow if you want timed practice or optional AI feedback (consent required).
              </p>
              <LinkButton size="sm" href={`/${content.relatedPracticeSkill}`}>
                Open {content.relatedPracticeSkill} workspace
              </LinkButton>
            </section>
          )}

          <Notice>
            The answers appear after you hand in your work.
          </Notice>
        </aside>
      </div>
    </div>
  );
}
