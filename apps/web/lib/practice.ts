import type { Answer, PracticeSection, Submission } from "@atlas/contracts";

/** Same rule the server uses for stored word counts. */
export const countWords = (text: string) => text.match(/\S+/gu)?.length ?? 0;

export type Group = PracticeSection["groups"][number];

/**
 * Which control a numbered position gets. Only label sets stated verbatim in the
 * source instructions get radio buttons; everything else is a typed answer, so the
 * interface never invents options the source does not print.
 */
export type Control = { kind: "labels"; options: string[] } | { kind: "text"; hint: string };

export function controlFor(group: Group): Control {
  const text = group.instructions_and_items.toUpperCase();
  const has = (word: string) => new RegExp(`\\b${word}\\b`).test(text);
  if (has("NOT GIVEN") && has("YES") && has("NO") && !has("TRUE"))
    return { kind: "labels", options: ["YES", "NO", "NOT GIVEN"] };
  if (has("NOT GIVEN") && has("TRUE") && has("FALSE")) return { kind: "labels", options: ["TRUE", "FALSE", "NOT GIVEN"] };
  const kind = group.kind.toLowerCase();
  if (/\(words\)|\(locations\)/.test(kind)) return {kind:"text",hint:"Use the wording in the source"};
  if (kind.includes("(letters)")) return {kind:"text",hint:"Letter from the list"};
  if (/heading/.test(kind)) return { kind: "text", hint: "Heading number, e.g. iv" };
  if (/multiple choice|matching|diagram|plan|map/.test(kind)) return { kind: "text", hint: "Letter, e.g. B" };
  if (/completion|summary|sentence|note|table|flow|form|short/.test(kind)) return { kind: "text", hint: "Words or a number from the source" };
  return { kind: "text", hint: "Your answer" };
}

/** Readable group name from the source label ("Academic Reading Sample Task – Summary" → "Summary"). */
export function groupLabel(group: Group) {
  const raw = group.kind.replace(/^.*Sample Task\s*[–-]\s*/i, "").replace(/[:\s]+$/, "");
  const names: Record<string, string> = { TFNG: "True / False / Not Given", YNNG: "Yes / No / Not Given" };
  if (names[raw]) return names[raw];
  if (/^page \d+/i.test(raw)) return "Questions";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export type Answers = Record<string, string>;

export function toSubmission(answers: Answers, controls: Map<string, Control>): Submission {
  const out: Record<string, Answer> = {};
  for (const [id, value] of Object.entries(answers)) {
    const v = value.trim();
    if (!v) continue;
    out[id] = { kind: controls.get(id)?.kind === "labels" ? "boolean" : "text", value: v.slice(0, 256) };
  }
  return { kind: "objective", answers: out };
}

export function fromSubmission(s: Submission | undefined | null): Answers {
  if (s?.kind !== "objective") return {};
  const out: Answers = {};
  for (const [id, a] of Object.entries(s.answers)) out[id] = Array.isArray(a.value) ? a.value.join(", ") : String(a.value);
  return out;
}

/** Local safety copy of unsaved work, kept only on this device. */
export const backup = {
  key: (session: string) => `atlas-draft:${session}`,
  read<T>(session: string): { value: T; at: number } | null {
    try {
      const raw = localStorage.getItem(backup.key(session));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  write(session: string, value: unknown) {
    try {
      localStorage.setItem(backup.key(session), JSON.stringify({ value, at: Date.now() }));
    } catch {
      /* storage full or disabled: the server draft is still the source of truth */
    }
  },
  clear(session: string) {
    try {
      localStorage.removeItem(backup.key(session));
    } catch {}
  },
};

/** Suggested time per activity, shown as an informational timer (sessions are never cut off). */
export function suggestedMinutes(area: string, sections = 1): number | null {
  if (/Writing Task 1/.test(area)) return 20;
  if (/Writing Task 2/.test(area)) return 40;
  if (/Reading/.test(area)) return sections >= 3 ? 60 : 20;
  if (/Speaking Part 2/.test(area)) return 3;
  return null;
}

export function formatClock(totalSeconds: number) {
  const s = Math.abs(Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Sections in question order (the source PDF and the database ids do not guarantee it). */
export function inOrder<T extends { groups: { first: number }[]; page: number }>(sections: T[]): T[] {
  return [...sections].sort((a, b) => (a.groups[0]?.first ?? a.page) - (b.groups[0]?.first ?? b.page));
}
