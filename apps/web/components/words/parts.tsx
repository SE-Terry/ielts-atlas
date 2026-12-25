"use client";
import type { WordLookUp, WordMeaning } from "@atlas/contracts";
import { ExternalLink } from "lucide-react";
import { type Vietnamese, cambridgeUrl } from "@/lib/words";
import { LinkButton, cx } from "@/components/ui";

const KIND: Record<string, string> = { adj: "adjective", adv: "adverb", prep: "preposition", pron: "pronoun", det: "determiner", conj: "conjunction", intj: "interjection", num: "number" };
const kind = (pos: string) => KIND[pos] ?? pos;

/** Google asks for its mark beside every translation, unchanged and linked. It keeps its white ground in every theme. */
export function GoogleMark() {
  return (
    <a href="https://translate.google.com/" target="_blank" rel="noreferrer noopener" className="inline-flex min-h-6 items-center rounded-sm bg-white px-1.5">
      {/* biome-ignore lint/performance/noImgElement: a small static mark that must stay as Google made it */}
      <img src="/illustrations/google-translate.png" alt="Powered by Google Translate" width={176} height={16} className="h-4 w-auto max-w-none" />
    </a>
  );
}

/** `exam` keeps the exam frame's own colours. */
export function VietnameseLine({ vietnamese, exam }: { vietnamese: Vietnamese; exam?: boolean }) {
  const muted = exam ? "text-exam-muted" : "text-ink-muted";
  if (vietnamese.state === "hidden") return null;
  return (
    <div aria-live="polite">
      <p className={cx("text-xs font-bold", muted)} lang="vi">
        Tiếng Việt
      </p>
      {vietnamese.state === "ready" ? (
        <>
          <p lang="vi-x-mtfrom-en" className="text-lg leading-snug font-bold break-words">
            {vietnamese.text}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <GoogleMark />
            <span className={cx("text-xs", muted)}>Automatic translation</span>
          </div>
        </>
      ) : (
        <p className={cx("text-sm", muted)}>{vietnamese.state === "waiting" ? "Translating…" : "Vietnamese is not available right now."}</p>
      )}
    </div>
  );
}

function Credit({ meaning }: { meaning: WordMeaning }) {
  const [name, href] =
    meaning.source === "simple"
      ? ["Simple English Wiktionary", `https://simple.wiktionary.org/wiki/${encodeURIComponent(meaning.headword.replaceAll(" ", "_"))}`]
      : ["Open English WordNet", "https://en-word.net/"];
  return (
    <p className="mt-2 text-xs text-ink-muted">
      Source:{" "}
      <a href={href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
        {name}
      </a>
      {meaning.source === "simple" ? ", CC BY-SA 4.0, shortened" : ", CC BY 4.0"}
    </p>
  );
}

export function Meanings({ found }: { found: WordLookUp }) {
  return (
    <div>
      <p className="text-xs font-bold text-ink-muted">{found.meanings[0]?.source === "simple" ? "In simple English" : "Meaning"}</p>
      {found.meanings.length ? (
        <>
          <ul className="mt-0.5 space-y-2">
            {found.meanings.map((m) => (
              <li key={`${m.headword}:${m.pos}:${m.text}`}>
                <p className="font-serif text-[1.0625rem] leading-snug">
                  <span className="mr-1.5 font-sans text-xs text-ink-muted">
                    {m.headword === found.word ? null : <strong className="mr-1 text-ink">{m.headword}</strong>}
                    {kind(m.pos)}{" "}
                  </span>
                  {m.text}
                </p>
                {m.example ? <p className="mt-0.5 text-sm text-ink-muted italic">“{m.example}”</p> : null}
              </li>
            ))}
          </ul>
          <Credit meaning={found.meanings[0]} />
        </>
      ) : (
        <p className="text-sm text-ink-muted">No simple meaning found. Cambridge may have it.</p>
      )}
    </div>
  );
}

/** Cambridge's own page: a small window of its own on a computer, a new tab on a phone. */
export function CambridgeLink({ word }: { word: string }) {
  const href = cambridgeUrl(word);
  return (
    <LinkButton
      size="sm"
      prefetch={false}
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || matchMedia("(pointer: coarse)").matches) return;
        e.preventDefault();
        window.open(href, "_blank", "popup,noopener,noreferrer,width=520,height=720");
      }}
    >
      Open in Cambridge <ExternalLink aria-hidden className="size-4" />
      <span className="sr-only">(new window)</span>
    </LinkButton>
  );
}
