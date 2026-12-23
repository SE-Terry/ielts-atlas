import type { StudyNote } from "@atlas/contracts";
import { MapPin, MapPinOff } from "lucide-react";
import { PLACE } from "@/lib/evidence";
import { Disclosure } from "./disclosure";
import { Standing } from "./standing";

/** The sentence, with the words that were found in it marked. */
function Found({ text, words }: { text: string; words: string }) {
  const at = words && words !== text ? text.indexOf(words) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-textbook-ink/15 px-0.5 text-ink">{words}</mark>
      {text.slice(at + words.length)}
    </>
  );
}

/** The published note on one question: readable at once, without AI. It says how exactly its evidence is known. */
export function QuestionNote({ note, href }: { note: StudyNote; href: string | null }) {
  const listening = note.skill === "listening";
  const place = PLACE[note.method];
  const known = note.excerpt !== null && place.quote !== null;
  const Icon = known && note.method !== "absent_not_given" ? MapPin : MapPinOff;
  return (
    <section aria-labelledby="question-note" className="max-w-[68ch] border-y border-rule py-5">
      <Standing value="teaching_note" />
      <h2 id="question-note" className="mt-1 text-lg font-extrabold tracking-tight text-ink">
        About this question
      </h2>
      <p className="prose-reading mt-2 text-ink">{note.explanation}</p>
      <p className="mt-4 flex items-center gap-1.5 text-sm font-bold text-ink">
        <Icon aria-hidden className="size-4 shrink-0 text-textbook-ink" /> {place.label}
      </p>
      {known ? (
        <figure className="mt-1">
          <figcaption className="text-sm text-ink-muted">{place.quote}</figcaption>
          <blockquote className="mt-2 rounded-xl bg-textbook-tint px-4 py-3 font-serif text-[1.0625rem] leading-relaxed text-ink"><Found text={note.display ?? note.excerpt ?? ""} words={note.excerpt ?? ""} /></blockquote>
        </figure>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">
          {note.method === "absent_not_given" ? "The passage neither says this nor says the opposite, so there is no sentence to show." : `Only the ${listening ? "part of the recording" : "section of the text"} is known, not the exact sentence.`}{" "}
          {href && note.method !== "absent_not_given" ? (
            <a href={href} className="font-bold text-primary-ink underline underline-offset-4">
              Read it in your results
            </a>
          ) : null}
        </p>
      )}
      {listening ? <p className="mt-2 text-sm text-ink-muted">The time in the recording is not known.</p> : null}
      <Disclosure summary="How to do this type of question" className="mt-2">
        <div className="mt-1 space-y-2 text-sm text-ink">
          <p>{note.strategy}</p>
          <p>
            <span className="font-bold">A common mistake:</span> {note.commonError}
          </p>
          {note.whyWrongAlternatives.length ? (
            <div>
              <p className="font-bold">Why other answers do not work</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {note.whyWrongAlternatives.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Disclosure>
      {note.humanVerified ? null : <p className="mt-2 text-xs text-ink-muted">Prepared by software. No person has checked this note yet, so trust the text over the note.</p>}
    </section>
  );
}
