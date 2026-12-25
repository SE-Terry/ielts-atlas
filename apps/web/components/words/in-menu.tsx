"use client";
import { useWord } from "@/lib/queries";
import { cambridgeUrl } from "@/lib/words";
import { VietnameseLine } from "./parts";

/** The selected word inside the Highlight and Note menu of a practice passage, in the exam frame's own look. */
export function WordInMenu({ text, onMeaning }: { text: string; onMeaning: () => void }) {
  const { look, vietnamese } = useWord({ text });
  const link = "inline-flex min-h-9 items-center text-sm font-bold text-exam-ink underline underline-offset-4 pointer-coarse:min-h-11";
  if (!look.data || look.data.state === "paused") return null;
  const { word, state } = look.data;
  return (
    <div className="w-64 max-w-full border-exam-rule px-3 py-2 text-exam-ink">
      {state === "found" && word && vietnamese ? (
        <>
          <p className="text-sm font-bold break-words">{word}</p>
          <VietnameseLine vietnamese={vietnamese} exam />
          <button type="button" className={link} onClick={onMeaning}>
            Meaning
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-exam-muted">{text.includes(" ") ? "No Vietnamese for this phrase. Try one word." : "No dictionary here has this word."}</p>
          <a className={link} href={cambridgeUrl(text)} target="_blank" rel="noreferrer noopener">
            Search in Cambridge
          </a>
        </>
      )}
    </div>
  );
}
