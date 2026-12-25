"use client";
import { AskTutor } from "@/components/companion/ask";
import {
  type Book,
  bookshelf,
  type ReadingPosition,
  readingPosition,
  type TextbookIntelligence,
  textbookIntelligence,
} from "@atlas/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bookmark, CheckCircle2, ChevronLeft, ChevronRight, Headphones, Minus, PlayCircle, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, assetUrl, messageOf } from "@/lib/api";
import { coursePath, sessionPath, useCourses } from "@/lib/learn";
import { NoteEditor } from "./learn/notes";
import { PagePractice } from "./learn/practice";
import { TextbookShelf, ReaderFrame } from "./resources/textbook";
import { Plate } from "./plate";
import { AudioPlayer } from "./practice/audio";
import {
  Button,

  Failure,
  Input,
  Label,
  LinkButton,
  PageHeader,
  RowsSkeleton,
  SectionTitle,
  Select,
  Tag,
} from "./ui";

function useTextbookIntelligence(id: string) {
  return useQuery({
    queryKey: ["textbook-intelligence", id],
    queryFn: ({ signal }) =>
      api<TextbookIntelligence>(`textbooks/${id}/intelligence`, {
        signal,
        schema: textbookIntelligence,
      }),
  });
}

const RELEVANCE_TAG: Record<string, string> = {
  academic_specific: "Academic",
  shared_ielts: "Shared IELTS",
  general_foundation: "Foundation",
  general_training_specific: "General Training",
};

/** A recording's file name as a learner would say it: "Mindset_L2_01.mp3" is Track 1. */
export function trackName(title: string) {
  const file = /^(.*?)[_ -]*(\d{1,3})([a-z]?)\.(?:mp3|m4a|wav|ogg)$/i.exec(title.trim());
  if (!file) return title;
  const cd = /(?:cd|disc)[_ -]*(\d+)/i.exec(file[1])?.[1];
  return `${cd ? `CD ${cd} · ` : ""}Track ${Number(file[2])}${file[3]}`;
}

const key = ["textbooks"];
export function useShelf() {
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<Book[]>("textbooks", { signal, schema: bookshelf }),
  });
}
function usePosition(id: string) {
  const cache = useQueryClient();
  return useMutation({
    scope: { id: `book-${id}` },
    mutationFn: async (body: ReadingPosition) => {
      await cache.cancelQueries({ queryKey: key });
      return api<ReadingPosition>(`textbooks/${id}`, { method: "PUT", body, schema: readingPosition });
    },
    onSuccess: (position) =>
      cache.setQueryData<Book[]>(key, (books) => books?.map((b) => (b.id === id ? { ...b, position } : b))),
  });
}
const path = (b: Book) => `/textbooks/${b.id}`;
function status(b: Book) {
  const docs = b.resources
    .filter((r) => r.pages.length)
    .sort((a, b) => Number(b.category === "student-book") - Number(a.category === "student-book"));
  return [
    docs.length
      ? docs.some((r) => r.category === "student-book")
        ? "PDF reader"
        : "PDF supplement"
      : "Companion study · No PDF",
    b.resources.some((r) => r.mime.startsWith("audio/")) ? "Audio" : "No audio",
    b.position.unit,
    b.position.ownPage ? `p. ${b.position.ownPage}` : b.position.page ? `Reader p. ${b.position.page}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function ResumeReading() {
  const books = useShelf().data?.filter(
    (book) =>
      book.position.page &&
      book.resources.some(
        (r) => r.id === book.position.resource && r.pages.includes(book.position.page ?? 0),
      ),
  );
  if (!books?.length) return null;
  return (
    <section>
      <SectionTitle>Continue reading</SectionTitle>
      {books.map((b) => (
        <Link
          key={b.id}
          href={path(b) + "/reader"}
          className="flex min-h-11 items-center font-bold text-primary-ink underline"
        >
          {b.title} · Page {b.position.page}
        </Link>
      ))}
    </section>
  );
}

export function BookReviews() {
  const today = new Date();
  const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return useShelf()
    .data?.filter((b) => b.position.review && b.position.review <= local)
    .map((b) => (
      <Link key={b.id} href={path(b)} className="block py-3 font-bold text-primary-ink underline">
        Review due · {b.title}
      </Link>
    ));
}
export function Textbooks({ id, reader }: { id?: string; reader?: boolean }) {
  const shelf = useShelf();
  if (shelf.error) return <Failure message={messageOf(shelf.error)} retry={() => shelf.refetch()} />;
  if (!shelf.data) return <RowsSkeleton />;
  const books = shelf.data;
  if (id) {
    const b = books.find((b) => b.id === id);
    return b ? (
      <Study key={id} book={b} reader={reader} />
    ) : (
      <Failure page title="Book unavailable" message="Return to Textbooks to select a current title." />
    );
  }
  const guide = books.find((b) => b.id === "field-guide" && b.resources.some((r) => r.pages.length));
  return (
    <>
      <PageHeader
        title="Textbooks"
        lede="Open shared study pages, listen to recordings or keep a log for your own copy."
      />
      {guide && (
        <div data-tour="book-guide" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-textbook-ink/30 bg-textbook-tint px-5 py-4">
          <div>
            <Link href={path(guide)} className="text-xl font-extrabold tracking-tight hover:underline">
              {guide.title}
            </Link>
            <p className="text-sm font-bold text-textbook-ink">Atlas original · {status(guide)}</p>
          </div>
          <LinkButton variant="primary" href={`${path(guide)}/reader`}>
            {guide.position.page ? "Continue reading" : "Open reader"} <ArrowRight size={17} aria-hidden />
          </LinkButton>
        </div>
      )}
      {!books.length && <p>No titles are available yet.</p>}
      {Array.from(new Set(books.filter((b) => b !== guide).map((b) => b.series))).map((series) => (
        <div key={series} data-tour="book-shelf" className="mt-8">
          <TextbookShelf title={series} hrefFor={book=>"/textbooks/"+book.id} books={books.filter(b=>b.series===series).map(b=>{
            const doc=b.resources.find(r=>r.category==="student-book")
            const tracks=b.resources.filter(r=>r.mime.startsWith("audio/")).length
            return {id:b.id,series,title:b.title,level:b.level,units:Object.keys(doc?.sections??{}).length,
              detail:[status(b),tracks ? tracks+" tracks":"",doc?.editionIsbn && "ISBN "+doc.editionIsbn,b.position.review && "Review "+b.position.review].filter(Boolean).join(" · "),
              resume:!!b.position.page && b.resources.some(r=>r.id===b.position.resource && r.pages.includes(b.position.page ?? 0))}
          })}/>
        </div>
      ))}
    </>
  );
}

function Study({ book: b, reader }: { book: Book; reader?: boolean }) {
  const searchParams = useSearchParams();
  const requestedAsset = searchParams.get("asset");
  const requestedPageRaw = searchParams.get("page");
  const requestedPage = requestedPageRaw ? Number(requestedPageRaw) : null;

  const state = useCourses();
  const intel = useTextbookIntelligence(b.id);
  const course = state.data?.courses.find((c) => c.id === b.programme);
  const session = state.data?.sessions.find((s) => s.course === course?.id && s.active);
  const docs = b.resources
    .filter((r) => r.pages.length)
    .sort((a, b) => Number(b.category === "student-book") - Number(a.category === "student-book"));
  const audio = b.resources.filter((r) => r.mime.startsWith("audio/"));
  const [track, setTrack] = useState("");

  const selected = docs.find((r) => r.id === requestedAsset) ?? docs.find((r) => r.id === b.position.resource) ?? docs[0];
  const reading = reader && selected;
  const page =
    requestedPage && selected?.pages.includes(requestedPage)
      ? requestedPage
      : selected?.id === b.position.resource && selected?.pages.includes(b.position.page ?? 0)
        ? b.position.page
        : ((selected && b.position.documents?.[selected.id]?.page) ?? selected?.pages[0]);
  const recordings = selected?.linkedAudio?.[String(page)] ?? [];
  const context = selected?.id + "-" + page;
  const activeTrack =
    audio.find((r) => context + ":" + r.id === track) ??
    audio.find((r) => recordings.includes(r.id)) ??
    audio[0];
  const mapped = reading && activeTrack && recordings.includes(activeTrack.id);
  const activeAlignment = intel.data?.verifiedAudio.find((a) => a.audioAsset === activeTrack?.id);
  const pageExercises = (intel.data?.exercises ?? []).filter(
    (e) => selected && e.asset === selected.id && page && page >= e.pageStart && page <= e.pageEnd,
  );
  const practice = (
    <nav className="flex flex-wrap gap-3 text-sm" aria-label="Related practice">
      {["Reading", "Listening", "Writing", "Speaking"].map((skill) => (
        <Link
          key={skill}
          className="inline-flex min-h-11 items-center font-bold text-primary-ink underline"
          href={"/" + skill.toLowerCase()}
        >
          {skill}
        </Link>
      ))}
    </nav>
  );
  return (
    <>
      <PageHeader
        back={reading ? { href: path(b), label: "Book details" } : { href: "/textbooks", label: "Textbooks" }}
        title={b.title}
        lede={reading ? (selected.title === b.title ? b.edition : selected.title) : b.description}
        actions={
          !reading && selected ? (
            <>
              <LinkButton variant="primary" href={`${path(b)}/reader`}>
                {b.position.page ? "Continue reading" : "Open reader"}
              </LinkButton>
              <LinkButton href="/learning/roadmap">Plan with this book</LinkButton>
            </>
          ) : null
        }
      />
      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-5">
          {reading ? (
            <>
              {docs.length > 1 && (
                <Select aria-label="Document" value={selected.id} onChange={(e) => show(e.target.value)}>
                  {docs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </Select>
              )}
              {selected.editionIsbn && (
                <p className="text-sm text-ink-muted">
                  ISBN {selected.editionIsbn} · PDF page numbers · Student study pages only
                </p>
              )}
              {page ? <Reader key={selected.id} book={b} file={selected} page={page} /> : null}
            </>
          ) : (
            <>
              <div data-tour="book-facts" className="space-y-2 border-y border-rule py-4 text-sm">
                <p className="font-bold">
                  {b.publisher} · {selected?.editionIsbn ? "Library ISBN " + selected.editionIsbn : b.edition}
                </p>
                {b.authorScope !== "series" && b.authors && <p>{b.authors.join(", ")}</p>}
                {b.url && (
                  <a className="inline-flex min-h-11 items-center text-primary-ink underline" href={b.url}>
                    Publisher reference · ISBN {b.isbn}
                  </a>
                )}
                {b.preview && (
                  <div>
                    <a
                      className="inline-flex min-h-11 items-center font-bold text-primary-ink underline"
                      href={b.preview}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Cambridge sample PDF{b.previewIsbn !== b.isbn ? " · earlier edition" : ""} (opens in new
                      tab)
                    </a>
                  </div>
                )}
                {b.band && <p>Target band {b.band}</p>}
                <p>
                  {selected
                    ? `Available in the reader · ${docs.map((d) => d.title).join(", ")}`
                    : "Use your own copy. No book PDF in the family library."}{" "}
                  {!audio.length && "No audio is available."}
                </p>
              </div>
              {intel.data && intel.data.units.length > 0 && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <SectionTitle>Academic units &amp; interactive exercises</SectionTitle>
                    <p className="text-xs text-ink-muted tabular-nums">
                      {intel.data.summary.totalUnits} units · {intel.data.summary.verifiedExercises} verified interactive{" "}
                      {intel.data.summary.verifiedExercises === 1 ? "exercise" : "exercises"} ·{" "}
                      {intel.data.summary.verifiedAudioTracks} verified audio tracks
                    </p>
                  </div>
                  <ol className="space-y-3">
                    {intel.data.units.map((u) => {
                      const unitExs = intel.data.exercises.filter((e) => e.unitKey === u.unitKey);
                      return (
                        <li key={u.unitKey} data-tour="book-units" className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-surface-sunk/60 px-4 py-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-extrabold tracking-tight text-ink">{u.title}</h3>
                                <Tag tone="accent">
                                  {RELEVANCE_TAG[u.academicClassification] ?? u.academicClassification}
                                </Tag>
                              </div>
                              <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                                PDF p.{u.pdfStartPage}–{u.pdfEndPage}
                                {u.printedStartPage ? ` (Printed p.${u.printedStartPage}–${u.printedEndPage ?? u.printedStartPage})` : ""}
                                {" · "}
                                {u.exerciseCount > 0
                                  ? `${u.completedExerciseCount}/${u.exerciseCount} interactive done`
                                  : "Reader study available"}
                                {u.verifiedAudioCount > 0 ? ` · ${u.verifiedAudioCount} ${u.verifiedAudioCount === 1 ? "recording" : "recordings"}` : ""}
                              </p>
                            </div>
                            <LinkButton
                              size="sm"
                              href={`${path(b)}/reader?asset=${u.asset}&page=${u.pdfStartPage}`}
                            >
                              Open in reader
                            </LinkButton>
                          </div>
                          {unitExs.length > 0 && (
                            <ul className="divide-y divide-rule">
                              {unitExs.map((ex) => (
                                <li
                                  key={ex.id}
                                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-hover"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="font-bold text-ink">{ex.title}</p>
                                    <p className="text-xs text-ink-muted">
                                      Ex {ex.exerciseNumber} · p.{ex.pageStart} · {ex.skill} · ~{ex.estimatedMinutes} min
                                      {ex.attemptCount > 0 && ex.lastScoreMax !== null
                                        ? ` · Last score ${ex.lastScoreRaw}/${ex.lastScoreMax}`
                                        : ex.attemptCount > 0
                                          ? " · Submitted for self-review"
                                          : ex.hasDraft
                                            ? " · Draft saved"
                                            : ""}
                                    </p>
                                  </div>
                                  <LinkButton
                                    size="sm"
                                    variant="secondary"
                                    href={`${path(b)}/exercises/${ex.id}`}
                                  >
                                    {ex.attemptCount > 0 ? (
                                      <>
                                        <CheckCircle2 aria-hidden className="size-4" /> Review
                                      </>
                                    ) : ex.hasDraft ? (
                                      "Resume"
                                    ) : (
                                      <>
                                        <PlayCircle aria-hidden className="size-4" /> Start
                                      </>
                                    )}
                                  </LinkButton>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </section>
              )}
              <Companion book={b} />
            </>
          )}
        </div>
        <aside className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
          {reading && page ? <AskTutor key={page} about={{ type: "textbook", id: b.id, page }} label="Ask about this page" size="sm" /> : null}
          {reading && page && (
            <section data-tour="reader-exercises" className="space-y-3 rounded-2xl border border-rule bg-surface p-4 shadow-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                  <Sparkles aria-hidden className="size-4 text-textbook-ink" />
                  Page {page} exercises
                </h2>
                <Tag tone={pageExercises.length ? "ready" : "plain"}>
                  {pageExercises.length ? `${pageExercises.length} verified` : "Reader page"}
                </Tag>
              </div>
              {pageExercises.length > 0 ? (
                <ul className="space-y-2.5">
                  {pageExercises.map((ex) => (
                    <li key={ex.id} className="rounded-xl border border-rule bg-surface-raised p-3">
                      <p className="text-sm font-bold text-ink">{ex.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {ex.skill} · ~{ex.estimatedMinutes} min
                        {ex.audioCount > 0 ? " · Verified audio" : ""}
                      </p>
                      <div className="mt-2">
                        <LinkButton
                          size="sm"
                          variant={ex.attemptCount === 0 ? "primary" : "secondary"}
                          href={`${path(b)}/exercises/${ex.id}`}
                        >
                          {ex.attemptCount > 0
                            ? "Review previous attempt"
                            : ex.hasDraft
                              ? "Resume exercise"
                              : "Start verified exercise"}
                        </LinkButton>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-ink-muted">
                  This page has no interactive exercise yet.
                </p>
              )}
            </section>
          )}
          {reading && audio.length > 0 && (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-sm font-bold text-ink" role="status">
                <Headphones aria-hidden className="size-4 text-listening-ink" />
                {mapped ? `Verified audio for page ${page}` : "Book audio · Choose a recording"}
              </p>
              {activeAlignment && (
                <p className="text-xs text-ink-muted">
                  {activeAlignment.classification.replace(/_/g, " ")} ·{" "}
                  {activeAlignment.transcriptProvenance === "publisher_verified"
                    ? "Publisher's transcript"
                    : "Audio recording"}
                </p>
              )}
            </div>
          )}
          {audio.length > 1 && (
            <div>
              <Label htmlFor="audio-track">Choose a recording</Label>
              <Select
                id="audio-track"
                value={activeTrack.id}
                onChange={(e) => setTrack(context + ":" + e.target.value)}
              >
                {[...audio]
                  .sort((a, b) => Number(recordings.includes(b.id)) - Number(recordings.includes(a.id)))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {recordings.includes(r.id) ? "Page " + page + " · " : ""}
                      {[r.unit, trackName(r.title)].filter(Boolean).join(" · ")}
                    </option>
                  ))}
              </Select>
            </div>
          )}
          {activeTrack &&
            [activeTrack].map((r) => {
              const transcript = r.transcript ?? activeAlignment?.transcriptText ?? null;
              return (
                <div key={r.id} data-tour="reader-audio">
                  <p className="mb-2 font-bold [overflow-wrap:anywhere]">{trackName(r.title)}</p>
                  <AudioPlayer asset={r.id} label={trackName(r.title)} />
                  {!transcript && activeAlignment?.transcriptHiddenUntilSubmit && (
                    <p className="py-2 text-xs text-ink-muted">
                      The transcript appears after you try the exercise that uses this recording.
                    </p>
                  )}
                  {transcript && (
                    <details>
                      <summary className="cursor-pointer py-3 font-bold text-primary-ink">
                        Transcript
                        {activeAlignment?.transcriptProvenance === "publisher_verified"
                          ? " (publisher's text)"
                          : ""}
                      </summary>
                      <p className="whitespace-pre-wrap font-serif text-sm leading-6">{transcript}</p>
                    </details>
                  )}
                </div>
              );
            })}
          {course && (
            <section className="space-y-2 border-y border-rule py-4">
              <SectionTitle>Related Atlas course</SectionTitle>
              <Link className="tap text-lg font-bold text-primary-ink underline" href={coursePath(course)}>
                {course.title}
              </Link>
              <p className="text-sm text-ink-muted">{course.level} · Independent practice</p>
              {session && <LinkButton href={sessionPath(session)}>Resume workbook</LinkButton>}
            </section>
          )}
          {state.data ? (
            <NoteEditor
              key={"notes-"+context}
              notes={state.data.notes}
              choices={[
                ...(reading && page
                  ? [
                      {
                        scope: "book:" + b.id + ":" + selected.id + ":" + page,
                        label: "Responses and notes · Page " + page,
                      },
                    ]
                  : []),
                { scope: `book:${b.id}`, label: b.title },
              ]}
            />
          ) : state.error ? (
            <Failure title="Notes unavailable" retry={() => state.refetch()} />
          ) : (
            <RowsSkeleton rows={2} />
          )}
          {reading && page && <PagePractice key={"practice-"+context} book={b.id} asset={selected.id} page={page} />}
          {practice}
          <Link className="inline-flex min-h-11 items-center font-bold text-primary-ink underline" href="/vocabulary">
            Vocabulary review
          </Link>
        </aside>
      </div>
    </>
  );
}

const fields = [
  ["edition", "My edition", 160],
  ["unit", "Current unit", 120],
  ["chapters", "Chapters studied", 2000],
  ["results", "Exercises completed and self-checked results", 4000],
  ["words", "Words to revisit", 2000],
] as const;
function Companion({ book: b }: { book: Book }) {
  const save = usePosition(b.id);
  const p = b.position;
  return (
    <form
      data-tour="study-log"
      className="space-y-4"
      onChange={() => save.reset()}
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        save.mutate({ ...data, ownPage: Number(data.ownPage) || null });
      }}
    >
      <SectionTitle>Study log</SectionTitle>
      {fields.map(([name, label, max]) => (
        <div key={name}>
          <Label htmlFor={name}>{label}</Label>
          {max > 160 ? (
            <textarea
              className="w-full rounded-md border border-rule-strong bg-surface p-3"
              rows={2}
              maxLength={max}
              name={name}
              id={name}
              defaultValue={p[name]}
            />
          ) : (
            <Input
              id={name}
              name={name}
              maxLength={max}
              defaultValue={
                p[name] ??
                (name === "edition"
                  ? (b.resources.find((r) => r.category === "student-book")?.editionIsbn ?? b.edition)
                  : "")
              }
            />
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-4">
        <div>
          <Label htmlFor="ownPage">Page in my copy</Label>
          <Input
            name="ownPage"
            id="ownPage"
            type="number"
            min={1}
            max={10000}
            defaultValue={p.ownPage ?? ""}
          />
        </div>
        <div>
          <Label htmlFor="review">Review date</Label>
          <Input name="review" id="review" type="date" defaultValue={p.review} />
        </div>
      </div>
      <Button type="submit" variant="primary" disabled={save.isPending}>
        Save progress
      </Button>
      {save.isSuccess && <p role="status">Study log saved</p>}
      {save.error && <p role="alert">{messageOf(save.error)}</p>}
    </form>
  );
}
/** The address names the document and page, so a link, a reload and the Back button all agree with what is shown. */
function show(asset: string, page?: number) {
  const q = new URLSearchParams({ asset, ...(page ? { page: String(page) } : {}) });
  window.history.replaceState(null, "", `?${q}`);
}

const SIZES = [1, 1.25, 1.5, 2, 2.5];
const SIZE_KEY = "atlas-reader-size";
/** How large pages are drawn: a choice for this screen, so it is kept on the device. */
function usePageSize() {
  const [size, setSize] = useState(1);
  useEffect(() => {
    const kept = Number(localStorage.getItem(SIZE_KEY));
    if (SIZES.includes(kept)) setSize(kept);
  }, []);
  const step = (by: 1 | -1) => {
    const next = SIZES[SIZES.indexOf(size) + by];
    if (!next) return;
    setSize(next);
    localStorage.setItem(SIZE_KEY, String(next));
  };
  return { size, step, smallest: size === SIZES[0], largest: size === SIZES.at(-1) };
}

function Reader({ book: b, file, page }: { book: Book; file: Book["resources"][number]; page: number }) {
  const save = usePosition(b.id);
  const saved = b.position.resource === file.id ? b.position : (b.position.documents?.[file.id] ?? {});
  const pages = file.pages;
  const index = pages.indexOf(page);
  const marks = [...(saved.marks ?? [])].sort((x, y) => x - y);
  const marked = marks.includes(page);
  const { size, step, smallest, largest } = usePageSize();
  const top = useRef<HTMLDivElement>(null);
  const [term, setTerm] = useState("");
  const [textMode, setTextMode] = useState(false);
  const text = useQuery({
    queryKey: [...key, b.id, file.id, "page", page],
    enabled: textMode,
    queryFn: ({ signal }) =>
      api<{ body: string }>(`textbooks/${b.id}/page?asset=${file.id}&page=${page}`, { signal }),
  });
  const search = useQuery({
    queryKey: [...key, b.id, file.id, term],
    enabled: !!term,
    queryFn: ({ signal }) =>
      api<{ page: number; excerpt: string }[]>(
        `textbooks/${b.id}/search?asset=${file.id}&q=${encodeURIComponent(term)}`,
        { signal },
      ),
  });
  const next = pages[index + 1];
  const previous = pages[index - 1];
  /** The page turns at once; the place is saved behind it. */
  const go = (n: number | undefined) => {
    if (!n || n === page) return;
    show(file.id, n);
    save.mutate({ resource: file.id, page: n });
  };
  const turn = (n: number | undefined) => {
    go(n);
    top.current?.scrollIntoView({ block: "start" });
  };
  // The next page is fetched while this one is read.
  useEffect(() => {
    if (next && !textMode) new Image().src = assetUrl(file.id, next);
  }, [file.id, next, textMode]);
  const arrows = useRef(go);
  arrows.current = go;
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target instanceof Element && e.target.closest("input, select, textarea, dialog, [role=slider], [data-scrolls]")) return;
      if (e.key === "ArrowRight") arrows.current(next);
      if (e.key === "ArrowLeft") arrows.current(previous);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [next, previous]);
  const sections = Object.entries(file.sections ?? {});
  return (
    <ReaderFrame title={file.title} page={page}>
      <div ref={top} data-tour="reader-find" className="grid scroll-mt-20 grid-cols-1 gap-3 sm:grid-cols-2">
        {sections.length > 0 ? (
          <div className="min-w-0">
            <Label htmlFor="unit-jump">Go to unit or lesson</Label>
            <Select
              id="unit-jump"
              value={sections.filter(([n]) => Number(n) <= page).at(-1)?.[0] ?? ""}
              onChange={(e) => go(Number(e.target.value))}
            >
              <option disabled value="">
                Choose a section
              </option>
              {sections.map(([n, label]) => (
                <option key={n} value={n}>
                  {label} · p. {n}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <form
          className="min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            setTerm(String(new FormData(e.currentTarget).get("q")).trim());
          }}
        >
          <Label htmlFor="find-text">Find text in this document</Label>
          <div className="flex gap-2">
            <Input id="find-text" name="q" maxLength={100} />
            <Button type="submit">Find</Button>
          </div>
        </form>
      </div>
      {term && (
        <div className="max-h-64 overflow-auto rounded-xl border border-rule bg-surface-sunk/60 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p role="status" className="text-sm font-bold">
              {search.error
                ? "Search unavailable"
                : search.data
                  ? `${search.data.length} ${search.data.length === 1 ? "page" : "pages"} with “${term}”`
                  : "Searching…"}
            </p>
            <Button variant="quiet" size="sm" onClick={() => setTerm("")}>
              Close results
            </Button>
          </div>
          <ul className="divide-y divide-rule">
            {search.data?.map((r) => (
              <li key={r.page}>
                <button
                  type="button"
                  className="block w-full cursor-pointer py-2.5 text-left text-sm hover:text-primary-ink"
                  onClick={() => {
                    go(r.page);
                    setTerm("");
                  }}
                >
                  <span className="font-bold text-primary-ink">Page {r.page}</span> · {r.excerpt}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div data-tour="reader-tools" className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
        <div className="flex items-center gap-1">
          <Button aria-label="Previous page" className="px-3" disabled={!previous} onClick={() => go(previous)}>
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <div className="w-32 shrink-0">
            <Select aria-label="Go to page" value={page} onChange={(e) => go(Number(e.target.value))}>
              {pages.map((n) => (
                <option key={n} value={n}>
                  Page {n}
                </option>
              ))}
            </Select>
          </div>
          <Button aria-label="Next page" className="px-3" disabled={!next} onClick={() => go(next)}>
            <ChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
        {!textMode && (
          <fieldset className="flex items-center">
            <legend className="sr-only">Page size</legend>
            <Button variant="quiet" aria-label="Smaller page" className="px-3" disabled={smallest} onClick={() => step(-1)}>
              <Minus aria-hidden className="size-4" />
            </Button>
            <output className="w-12 text-center text-sm tabular-nums">{size * 100}%</output>
            <Button variant="quiet" aria-label="Larger page" className="px-3" disabled={largest} onClick={() => step(1)}>
              <Plus aria-hidden className="size-4" />
            </Button>
          </fieldset>
        )}
        <Button aria-pressed={textMode} onClick={() => setTextMode(!textMode)}>
          {textMode ? "Show printed page" : "Read as text"}
        </Button>
        <Button
          aria-label={marked ? "Remove bookmark" : "Bookmark this page"}
          disabled={save.isPending}
          onClick={() => save.mutate({ resource: file.id, page, marks: marked ? marks.filter((n) => n !== page) : [...marks, page] })}
        >
          <Bookmark aria-hidden className={marked ? "size-4 fill-current" : "size-4"} />
          {marked ? "Bookmarked" : "Bookmark"}
        </Button>
      </div>
      {marks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-ink-muted">Saved pages</span>
          {marks.map((n) => (
            <Button key={n} size="sm" variant="quiet" aria-label={`Saved page ${n}`} aria-current={n === page ? "page" : undefined} onClick={() => go(n)}>
              {n}
            </Button>
          ))}
        </div>
      )}
      {save.error && (
        <p role="alert" className="text-sm text-wrong">
          Your place could not be saved. {messageOf(save.error)}
        </p>
      )}
      <p className="sr-only" role="status">
        Page {page}
      </p>
      {textMode ? (
        <div data-tour="reader-page" className="max-w-prose whitespace-pre-wrap font-serif text-lg leading-8 [overflow-wrap:anywhere]">
          {text.error
            ? "Text unavailable"
            : text.data
              ? text.data.body || "This page is image-only. Choose Show printed page."
              : "Loading text…"}
        </div>
      ) : (
        <Plate
          tour="reader-page"
          key={page}
          priority
          asset={file.id}
          page={page}
          size={size}
          alt={`${file.title} · Page ${page}`}
          caption={`Page ${page} · ${index + 1} of ${pages.length}`}
        />
      )}
      <nav aria-label="Turn the page" className="flex items-center justify-between gap-2">
        <Button aria-label="Previous page" disabled={!previous} onClick={() => turn(previous)}>
          <ChevronLeft aria-hidden className="size-4" /> Previous
        </Button>
        <Button aria-label="Next page" disabled={!next} onClick={() => turn(next)}>
          Next <ChevronRight aria-hidden className="size-4" />
        </Button>
      </nav>
    </ReaderFrame>
  );
}
