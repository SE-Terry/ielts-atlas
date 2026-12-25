"use client";
import type { Paper, Practice, PracticeSection, Prompt, Section } from "@atlas/contracts";
import { useQuery } from "@tanstack/react-query";
import * as c from "@atlas/contracts";
import { api } from "./api";
import { groupLabel } from "./practice";

/** "reading-ac-2" → "Academic Reading practice test 2". */
export function paperName(p: Pick<Paper, "name" | "area">) {
  if (p.name.startsWith("Cambridge ")) return p.name;
  const n = /(\d+)$/.exec(p.name)?.[1];
  return `${p.area} practice test${n ? ` ${n}` : ""}`;
}

/** The name a recording has in the list, also on its own page. `n` is its place in the whole list, from 1; 0 while that is unknown. */
export function recordingName(s: Pick<Section, "id" | "source"> & { positions?: number }, n: number) {
  if (s.source === "cambridge-19") {
    const [, test, part] = /-t(\d+)-p(\d+)$/.exec(s.id) ?? [];
    return test ? `Cambridge 19 · Test ${test} · Part ${part}` : "Cambridge 19 · Listening";
  }
  if (s.source === "cambridge-21") return `Cambridge 21 · Listening ${s.id.slice(-1)} · All four parts`;
  return `Listening ${s.positions === 40 ? "test" : "exercise"}${n ? ` ${n}` : ""}`;
}

/** "page 9", "pages 9–11". */
export const pageRange = (from: number | null, to: number | null, word = "page") => (from === to || !to ? `${word} ${from}` : `${word}s ${from}–${to}`);

export function sectionName(s: PracticeSection, ordinal?: number) {
  if (s.audio) return `Listening · ${groupLabel(s.groups[0] ?? { kind: "exercise" } as PracticeSection["groups"][number])}`;
  return `${s.area} passage${ordinal ? ` ${ordinal}` : ""} · questions ${s.groups[0]?.first ?? "?"}–${s.groups.at(-1)?.last ?? "?"}`;
}

/** Cut at a word, never inside one. */
export function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : max - 1).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** A prompt's own words on one line, without source boilerplate. */
export function promptStatement(p: Pick<Prompt, "body" | "cue">) {
  return (p.cue ?? p.body)
    .replace(/Sample IELTS Academic Writing Task \d/gi, "")
    .replace(/(Academic|General Training) Writing Sample Task\s*[–-]\s*\w+/gi, "")
    .replace(/WRITING TASK \d/g, "")
    .replace(/You should spend about \d+ minutes on this task\.?/gi, "")
    .replace(/^\s*(Task\s*0?\d\s*:?|\*|¢|e Task)\s*/i, "")
    .replace(/\s+/g, " ")
    .replace(/(\S)\s*You should say\b.*$/i, "$1")
    .trim();
}

/** First meaningful line of a prompt, without source boilerplate. */
export function promptHeadline(p: Pick<Prompt, "body" | "cue" | "topic" | "questions">, max = 140) {
  const text = p.topic && !p.cue && p.questions.length ? `${p.topic}: ${p.questions[0].replace(/^\s*\d+[).:]?\s+/, "")}` : promptStatement(p);
  return shorten(text, max);
}

/** `mark` is the shelf mark: the area name (e.g. "Academic Writing Task 2") or a kind. */
export type Title = { title: string; detail: string; href: string; mark: string };

/** Resolve a practice session to something a learner recognises. */
export function useSessionTitle(p: Practice) {
  const first = p.selection[0]?.id;
  return useQuery({
    queryKey: ["session-title", p.id],
    staleTime: Infinity,
    queryFn: async (): Promise<Title> => {
      // A mock exam's material is closed to the practice catalogue, so its section is named, not looked up.
      if (p.exam) return { title: `${p.skill[0].toUpperCase()}${p.skill.slice(1)} exam section`, detail: "Mock exam", href: `/exams/${p.exam}`, mark: p.skill };
      if (p.skill === "writing" || p.skill === "speaking") {
        const q = await api<Prompt>(`${p.skill}/questions/${first}`, { schema: c.prompt });
        if (p.selection.length > 1)
          return { title: `${p.selection.length} speaking prompts`, detail: `Starting with ${q.area}`, href: `/practice/${p.id}`, mark: "speaking" };
        return { title: promptHeadline(q, 90), detail: q.area, href: `/practice/${p.id}`, mark: q.area };
      }
      if (p.mode === "paper") {
        const paper = await api<Paper>(`reading/tests/${first}`, { schema: c.paper.passthrough() });
        return { title: paperName(paper), detail: "Complete paper", href: `/practice/${p.id}`, mark: paper.area };
      }
      const path = p.skill === "listening" ? "listening/exercises" : "reading/passages";
      const s = await api<PracticeSection>(`${path}/${first}`, { schema: c.sectionDetail });
      const count = s.groups.reduce((n, g) => n + g.items.length, 0);
      return { title: sectionName(s), detail: `${count} answer positions`, href: `/practice/${p.id}`, mark: s.area };
    },
  });
}

const kindPath: Record<string, string> = {
  writing: "writing/questions",
  speaking: "speaking/questions",
  vocabulary: "vocabulary",
  papers: "reading/tests",
  reading: "reading/passages",
  listening: "listening/exercises",
  assessment: "assessment/resources",
};

/** Resolve a bookmark to a title and link. Topics, phrases and supplements come from their lists. */
export function useBookmarkTitle(id: string, kind: string) {
  return useQuery({
    queryKey: ["bookmark-title", id],
    staleTime: Infinity,
    retry: false,
    queryFn: async (): Promise<Title> => {
      switch (kind) {
        case "writing":
        case "speaking": {
          const q = await api<Prompt>(`${kindPath[kind]}/${id}`, { schema: c.prompt });
          return { title: promptHeadline(q, 110), detail: q.area, href: `/${kind}/${id}`, mark: q.area };
        }
        case "vocabulary": {
          const v = await api<c.VocabularyEntry>(`vocabulary/${id}`, { schema: c.vocabulary });
          return { title: v.word, detail: [v.level, v.part_of_speech, v.guideword].filter(Boolean).join(" · "), href: `/vocabulary/${id}`, mark: "vocabulary" };
        }
        case "papers": {
          const paper = await api<Paper>(`reading/tests/${id}`, { schema: c.paper.passthrough() });
          return { title: paperName(paper), detail: "Reading paper", href: `/reading/${id}`, mark: paper.area };
        }
        case "reading":
        case "listening": {
          const s = await api<PracticeSection>(`${kindPath[kind]}/${id}`, { schema: c.sectionDetail });
          return { title: sectionName(s), detail: s.area, href: `/${kind}/${id}`, mark: s.area };
        }
        case "assessment": {
          const r = await api<c.Resource>(`assessment/resources/${id}`, { schema: c.resource });
          return { title: resourceName(r.topic), detail: "Assessment resource", href: `/library/resources/${id}`, mark: "assessment" };
        }
        case "topic": {
          let found: c.SpeakingTopic | undefined;
          for (let offset = 0; !found && offset < 2000; offset += 100) {
            const page = await api<c.SpeakingTopic[]>(`speaking/topics?limit=100&offset=${offset}`, { schema: c.speakingTopic.array() });
            found = page.find((t) => t.id === id);
            if (page.length < 100) break;
          }
          return { title: found?.topic ?? "Speaking topic", detail: "Speaking topic", href: found ? `/speaking?topic=${encodeURIComponent(found.topic)}` : "/speaking", mark: "topic" };
        }
        case "supplement":
          return { title: "Study guide", detail: "Library", href: `/library/documents/${id}`, mark: "supplement" };
        case "phrases":
          return { title: "Bilingual phrase", detail: "Library", href: "/library?tab=phrases", mark: "phrases" };
        default:
          return { title: "Saved item", detail: kind, href: "/", mark: kind };
      }
    },
  });
}

/** "writing-band-descriptors-task-2" style topics → readable names. */
export function resourceName(topic: string) {
  const t = topic.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
