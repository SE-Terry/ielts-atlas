"use client";
import { type Book, type ReadingPosition, bookshelf, readingPosition } from "@atlas/contracts";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Bookmark, ArrowRight } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { useCourses, coursePath, sessionPath } from "@/lib/learn";
import {
  Button,
  LinkButton,
  PageHeader,
  Failure,
  Input,
  Label,
  Select,
  RowsSkeleton,
  SectionTitle,
  cx,
} from "./ui";
import { AudioPlayer } from "./practice/audio";
import { Plate } from "./plate";
import { NoteEditor } from "./learn/notes";

const key = ["textbooks"];
function useShelf() {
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
  const docs = b.resources.filter((r) => r.pages.length);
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
      <Failure title="Book unavailable" message="Return to Textbooks to select a current title." />
    );
  }
  const guide = books.find((b) => b.id === "field-guide" && b.resources.some((r) => r.pages.length));
  return (
    <>
      <PageHeader
        title="Textbooks"
        lede="Follow along with your own copy, record exercises and plan a review."
      />
      {guide && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-y border-rule-strong bg-ochre-tint px-5 py-4">
          <div>
            <Link href={path(guide)} className="font-serif text-xl font-semibold hover:underline">
              {guide.title}
            </Link>
            <p className="text-sm font-bold text-ochre-ink">Atlas original · {status(guide)}</p>
          </div>
          <LinkButton variant="primary" href={`${path(guide)}/reader`}>
            {guide.position.page ? "Continue reading" : "Open reader"} <ArrowRight size={17} aria-hidden />
          </LinkButton>
        </div>
      )}
      {!books.length && <p>No titles are available yet.</p>}
      {Array.from(new Set(books.filter((b) => b !== guide).map((b) => b.series))).map((series) => (
        <section key={series} className="mt-8">
          <h2 className="mb-4 font-serif text-2xl font-semibold">{series}</h2>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
            {books
              .filter((b) => b.series === series)
              .map((b) => (
                <li key={b.id}>
                  <Link className="group block" href={path(b)}>
                    <span
                      className={cx(
                        "flex min-h-40 flex-col justify-between gap-5 rounded-md border border-rule-strong px-3 py-4 sm:px-5",
                        series === "Complete IELTS" ? "bg-primary-tint text-ink" : "bg-shell text-on-shell",
                      )}
                    >
                      <span className="text-sm font-bold">{b.series}</span>
                      <span className="border-t border-current pt-2 font-serif text-xl font-semibold group-hover:underline sm:text-2xl">
                        {b.level}
                      </span>
                    </span>
                    <span className="mt-2 block text-sm text-ink-muted">{status(b)}</span>
                    {b.position.review && (
                      <span className="text-sm text-ochre-ink">Review {b.position.review}</span>
                    )}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Study({ book: b, reader }: { book: Book; reader?: boolean }) {
  const state = useCourses();
  const course = state.data?.courses.find((c) => c.id === b.programme);
  const session = state.data?.sessions.find((s) => s.course === course?.id && s.active);
  const docs = b.resources.filter((r) => r.pages.length);
  const audio = b.resources.filter((r) => r.mime.startsWith("audio/"));
  const [track, setTrack] = useState("");
  const activeTrack = audio.find((r) => r.id === track) ?? audio[0];
  const [doc, setDoc] = useState(b.position.resource);
  const selected = docs.find((r) => r.id === doc) ?? docs[0];
  const reading = reader && selected;
  return (
    <>
      <PageHeader
        back={reading ? { href: path(b), label: "Book details" } : { href: "/textbooks", label: "Textbooks" }}
        title={b.title}
        lede={reading ? (selected.title === b.title ? b.edition : selected.title) : b.description}
        actions={
          !reading && selected ? (
            <LinkButton variant="primary" href={`${path(b)}/reader`}>
              {b.position.page ? "Continue reading" : "Open reader"}
            </LinkButton>
          ) : null
        }
      />
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-5">
          {reading ? (
            <>
              {docs.length > 1 && (
                <Select aria-label="Document" value={selected.id} onChange={(e) => setDoc(e.target.value)}>
                  {docs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </Select>
              )}
              <Reader key={selected.id} book={b} file={selected} />
            </>
          ) : (
            <>
              <div className="space-y-2 border-y border-rule py-4 text-sm">
                <p className="font-bold">
                  {b.publisher} · {b.edition}
                </p>
                {b.authorScope !== "series" && b.authors && <p>{b.authors.join(", ")}</p>}
                {b.url && (
                  <a className="text-primary-ink underline" href={b.url}>
                    Publisher record · ISBN {b.isbn}
                  </a>
                )}
                {b.preview && (
                  <div>
                    <a
                      className="font-bold text-primary-ink underline"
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
              <Companion book={b} />
            </>
          )}
        </div>
        <aside className="min-w-0 space-y-6">
          {audio.length > 1 && (
            <div>
              <Label htmlFor="audio-track">Choose a recording</Label>
              <Select id="audio-track" value={activeTrack.id} onChange={(e) => setTrack(e.target.value)}>
                {audio.map((r) => (
                  <option key={r.id} value={r.id}>
                    {[r.unit, r.track, r.title].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {activeTrack &&
            [activeTrack].map((r) => (
              <div key={r.id}>
                <p className="mb-2 font-bold [overflow-wrap:anywhere]">{r.title}</p>
                <AudioPlayer asset={r.id} label={r.title} />
                {r.transcript && (
                  <details>
                    <summary className="cursor-pointer py-3 font-bold text-primary-ink">Transcript</summary>
                    {r.transcript}
                  </details>
                )}
              </div>
            ))}
          {course && (
            <section className="space-y-2 border-y border-rule py-4">
              <SectionTitle>Related Atlas course</SectionTitle>
              <Link className="block font-serif text-xl text-primary-ink underline" href={coursePath(course)}>
                {course.title}
              </Link>
              <p className="text-sm text-ink-muted">{course.level} · Independent practice</p>
              {session && <LinkButton href={sessionPath(session)}>Resume workbook</LinkButton>}
            </section>
          )}
          {state.data ? (
            <NoteEditor notes={state.data.notes} choices={[{ scope: `book:${b.id}`, label: b.title }]} />
          ) : state.error ? (
            <Failure title="Notes unavailable" retry={() => state.refetch()} />
          ) : (
            <RowsSkeleton rows={2} />
          )}
          <Link className="block font-bold text-primary-ink underline" href="/vocabulary">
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
              defaultValue={p[name] ?? (name === "edition" ? b.edition : "")}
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
function Reader({ book: b, file }: { book: Book; file: Book["resources"][number] }) {
  const save = usePosition(b.id);
  const saved = b.position.resource === file.id ? b.position : {};
  const pages = file.pages;
  const page = saved.page && pages.includes(saved.page) ? saved.page : pages[0];
  const index = pages.indexOf(page);
  const marks = saved.marks ?? [];
  const marked = marks.includes(page);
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
  function go(n: number, bookmarks?: number[]) {
    save.mutate({ resource: file.id, page: n, marks: bookmarks });
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={save.isPending || index === 0} onClick={() => go(pages[index - 1])}>
          Previous
        </Button>
        <div>
          <Select
            aria-label="Go to page"
            disabled={save.isPending}
            value={page}
            onChange={(e) => go(Number(e.target.value))}
          >
            {pages.map((n) => (
              <option key={n} value={n}>
                Page {n}
                {marks.includes(n) ? " · Saved" : ""}
              </option>
            ))}
          </Select>
        </div>
        <Button disabled={save.isPending || index === pages.length - 1} onClick={() => go(pages[index + 1])}>
          Next
        </Button>
        <Button
          aria-pressed={marked}
          disabled={save.isPending}
          onClick={() => go(page, marked ? marks.filter((n) => n !== page) : [...marks, page])}
        >
          <Bookmark size={16} aria-hidden />
          {marked ? "Bookmarked" : "Bookmark"}
        </Button>
      </div>
      {save.error && <p role="alert">Could not save position. {messageOf(save.error)}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setTerm(String(new FormData(e.currentTarget).get("q")).trim());
        }}
      >
        <Input
          name="q"
          maxLength={100}
          aria-label="Find text in this document"
          placeholder="Find text in this document"
        />
        <Button type="submit">Find</Button>
      </form>
      {term && (
        <div className="max-h-52 overflow-auto">
          <Button variant="quiet" onClick={() => setTerm("")}>
            Close results
          </Button>
          <p role="status">
            {search.error
              ? "Search unavailable"
              : search.data
                ? `${search.data.length} pages found`
                : "Searching…"}
          </p>
          {search.data?.map((r) => (
            <button
              type="button"
              className="block cursor-pointer py-2 text-left text-primary-ink hover:underline"
              key={r.page}
              onClick={() => {
                go(r.page);
                setTerm("");
              }}
            >
              Page {r.page} · {r.excerpt}
            </button>
          ))}
        </div>
      )}
      <p className="sr-only" role="status">
        Page {page}
      </p>
      <Button aria-pressed={textMode} onClick={() => setTextMode(!textMode)}>
        {textMode ? "Show printed page" : "Read as text"}
      </Button>
      {textMode ? (
        <div className="max-w-prose whitespace-pre-wrap font-serif text-lg leading-8 [overflow-wrap:anywhere]">
          {text.error ? "Text unavailable" : (text.data?.body ?? "Loading text…")}
        </div>
      ) : (
        <Plate
          key={page}
          priority
          asset={file.id}
          page={page}
          alt={`${file.title} · Page ${page}`}
          caption={`Page ${page} · ${pages.length} available`}
        />
      )}
    </>
  );
}
