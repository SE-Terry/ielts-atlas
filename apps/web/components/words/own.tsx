"use client";
import { type Card, OWN_WORD_LIMITS as MAX, type OwnWord, type OwnWordInput } from "@atlas/contracts";
import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { ApiError, messageOf } from "@/lib/api";
import { useAddWord, useDeck, useLookUp } from "@/lib/queries";
import { Button, Input, Label, cx } from "@/components/ui";

/** The server's answer when no dictionary knows a word: only then must the learner write what it means. */
const unknown = (e: unknown) => e instanceof ApiError && e.status === 422;

/**
 * Puts a word in the learner's deck. A word a dictionary knows takes one press; for any other word the form opens.
 * Give it `key={text}` where the text can change. `link={false}`: the page has a link to the word already.
 */
export function AddWord({ text, link = true, newTab, variant }: { text: string; link?: boolean; newTab?: boolean; variant?: ComponentProps<typeof Button>["variant"] }) {
  const deck = useDeck();
  const look = useLookUp({ text });
  const add = useAddWord();
  const [saved, setSaved] = useState<Card | null>(null);
  // "Forsaken" is there when "forsake" is.
  const word = look.data?.word ?? text;
  const card = saved ?? deck.data?.find((c) => !c.suspended && (c.id === look.data?.entry || c.own?.word.toLowerCase() === word.toLowerCase()));
  if (card) return <InDeck href={link ? `/vocabulary/${card.id}` : null} word={word} newTab={newTab} />;
  if (text.length > MAX.word || !/\p{L}/u.test(text)) return null;
  if (unknown(add.error))
    return (
      <div className="w-full max-w-xl rounded-lg border border-rule bg-surface px-4 py-4">
        <p className="mb-4 text-sm text-ink-muted">No dictionary in Atlas knows this word. Write what it means, and it goes into your deck.</p>
        <OwnWordForm needed start={{ word: text }} onSaved={setSaved} />
      </div>
    );
  return (
    <>
      <Button size="sm" variant={variant} disabled={deck.isPending} busy={add.isPending} onClick={() => add.mutate({ word: text }, { onSuccess: setSaved })}>
        <Plus aria-hidden className="size-4" />
        Add to my words
      </Button>
      {add.error ? (
        <p role="alert" className="w-full text-sm text-wrong">
          {messageOf(add.error)}
        </p>
      ) : null}
    </>
  );
}

function InDeck({ href, word, newTab }: { href: string | null; word: string; newTab?: boolean }) {
  return (
    <p role="status" className="inline-flex min-h-9 flex-wrap items-center gap-x-2 text-sm pointer-coarse:min-h-11">
      <Check aria-hidden className="size-4 text-correct" />
      <span>In your deck</span>
      {href ? (
        <Link href={href} {...(newTab ? { target: "_blank" } : {})} className="tap font-bold text-primary-ink underline underline-offset-4">
          Open<span className="sr-only"> {word}</span>
        </Link>
      ) : null}
    </p>
  );
}

const areaBase =
  "w-full rounded-lg border border-rule-strong bg-surface-raised px-3 py-2.5 text-base text-ink placeholder:text-ink-muted/80 focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-focus";

/** A learner's own word: to add one, or to change one. `save` is for changing; without it the word is added. */
export function OwnWordForm({
  start,
  needed,
  save,
  onSaved,
  onCancel,
}: {
  start?: Partial<OwnWord>;
  /** No dictionary knows the word: do not say that the meaning can be left out. */
  needed?: boolean;
  save?: { run: (word: OwnWordInput) => void; busy: boolean; error: unknown };
  onSaved?: (card: Card, word: string) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const add = useAddWord();
  const [word, setWord] = useState({ word: start?.word ?? "", meaning: start?.meaning ?? "", example: start?.example ?? "", vietnamese: start?.vietnamese ?? "" });
  const error = save ? save.error : add.error;
  const missing = unknown(error);
  const meaning = useRef<HTMLTextAreaElement>(null);
  const first = useRef<HTMLInputElement>(null);
  // The word is there already: the next thing to write is what it means.
  const known = !!start?.word;
  useEffect(() => (known ? meaning : first).current?.focus(), [known]);
  useEffect(() => {
    if (missing) meaning.current?.focus();
  }, [missing]);
  const field = (name: keyof typeof word) => ({
    id: `${id}-${name}`,
    value: word[name],
    maxLength: MAX[name],
    onChange: (e: { target: { value: string } }) => setWord({ ...word, [name]: e.target.value }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (save) save.run(word);
        else add.mutate(word, { onSuccess: (card) => onSaved?.(card, word.word.trim()) });
      }}
      className="space-y-4"
    >
      <div>
        <Label htmlFor={`${id}-word`}>Word or phrase</Label>
        <Input ref={first} {...field("word")} required autoComplete="off" autoCapitalize="none" />
      </div>
      <div>
        <Label htmlFor={`${id}-meaning`}>What it means</Label>
        <textarea ref={meaning} {...field("meaning")} rows={2} aria-invalid={missing || undefined} aria-describedby={`${id}-help`} className={cx(areaBase, missing && "border-wrong")} />
        <p id={`${id}-help`} role={missing ? "alert" : undefined} className={cx("mt-1 text-sm", missing ? "text-wrong" : "text-ink-muted")}>
          {missing ? messageOf(error) : `In English or in your language.${needed ? "" : " If a dictionary knows the word, you can leave this empty."}`}
        </p>
      </div>
      <div>
        <Label htmlFor={`${id}-example`} hint="(if you like)">
          Example
        </Label>
        <Input {...field("example")} autoComplete="off" />
      </div>
      <div>
        <Label htmlFor={`${id}-vietnamese`} hint="(if you like)">
          Vietnamese
        </Label>
        <Input {...field("vietnamese")} lang="vi" autoComplete="off" autoCapitalize="none" />
      </div>
      {error && !missing ? (
        <p role="alert" className="text-sm text-wrong">
          {messageOf(error)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={save ? save.busy : add.isPending}>
          {save ? "Save" : "Add to my words"}
        </Button>
        {onCancel ? (
          <Button variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** What the learner wrote, marked as theirs. Nothing when a dictionary is all there is. */
export function OwnMeaning({ own, className, children }: { own: OwnWord; className?: string; children?: ReactNode }) {
  if (!own.meaning && !own.example && !own.vietnamese) return children ?? null;
  return (
    <section aria-label="Your own note of this word" className={cx("space-y-3 rounded-lg border border-rule bg-surface px-4 py-4", className)}>
      {own.meaning ? (
        <div>
          <p className="text-xs font-bold text-ink-muted">Your meaning</p>
          <p className="mt-0.5 font-serif text-[1.0625rem] leading-snug break-words whitespace-pre-line">{own.meaning}</p>
        </div>
      ) : null}
      {own.example ? (
        <div>
          <p className="text-xs font-bold text-ink-muted">Your example</p>
          <p className="mt-0.5 text-ink-muted italic break-words">“{own.example}”</p>
        </div>
      ) : null}
      {own.vietnamese ? (
        <div>
          <p className="text-xs font-bold text-ink-muted" lang="vi">
            Tiếng Việt
          </p>
          <p lang="vi" className="text-lg leading-snug font-bold break-words">
            {own.vietnamese}
          </p>
        </div>
      ) : null}
    </section>
  );
}
