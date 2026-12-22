/**
 * The Academic IELTS format this application simulates, and the scoring rules it relies on.
 * Every number is sourced in docs/phase8-academic-format.md (checked 22 December 2026).
 * Pure: no database, no clock.
 */
import type { ExamSkill } from "../../../../packages/contracts/exams";

/** The order of the sections on test day. Speaking may be on another day. */
export const ORDER: ExamSkill[] = ["listening", "reading", "writing", "speaking"];
export const FORMAT = {
  reading: { sections: 3, questions: 40, seconds: 60 * 60 },
  /** Computer-delivered: the recording once, then two minutes to check (no ten-minute transfer). */
  listening: { parts: 4, questions: 40, checkSeconds: 120 },
  writing: { seconds: 60 * 60, tasks: [{ part: 1, minutes: 20, minWords: 150 }, { part: 2, minutes: 40, minWords: 250 }] },
  /**
   * 11 to 14 minutes in the test. Each part is one recording; the recording limit of the existing
   * speech pipeline is four minutes, so Parts 1 and 3 run for up to four of their "4-5 minutes".
   */
  speaking: { parts: [{ part: 1, seconds: 240, prepare: 0 }, { part: 2, seconds: 120, prepare: 60 }, { part: 3, seconds: 240, prepare: 0 }] },
} as const;
/**
 * Simulation allowances (choices of this application, not IELTS rules). Listening: time to press
 * play and to recover a dropped connection without losing the end of the recording. Speaking: time
 * to save three recordings and move between parts.
 */
export const ALLOWANCE = { listening: 180, speaking: 8 * 60, network: 15 } as const;
export const listeningSeconds = (recording: number) => Math.ceil(recording) + FORMAT.listening.checkSeconds + ALLOWANCE.listening;
export const speakingSeconds = () => FORMAT.speaking.parts.reduce((n, p) => n + p.seconds + p.prepare, 0) + ALLOWANCE.speaking;

/**
 * IELTS publishes average raw marks for four bands only, and says they vary slightly between test
 * versions. Between two published marks the band is one of two half bands, so an estimate is a
 * range; nothing in between is invented.
 */
export const ANCHORS = {
  listening: [{ band: 8, raw: 35 }, { band: 7, raw: 30 }, { band: 6, raw: 23 }, { band: 5, raw: 16 }],
  reading: [{ band: 8, raw: 35 }, { band: 7, raw: 30 }, { band: 6, raw: 23 }, { band: 5, raw: 15 }],
} as const;
export type Range = { low: number; high: number };
export function rawToBand(skill: "reading" | "listening", raw: number): Range | null {
  const at = ANCHORS[skill].find((a) => raw >= a.raw);
  if (!at) return null; // below the lowest published mark
  return { low: at.band, high: at.band === 8 ? 9 : at.band + 0.5 };
}

/** Nearest half band; .25 and .75 round up, as published. */
export const nearestHalf = (n: number) => Math.floor(n * 2 + 0.5) / 2;

/** Task 2 contributes twice as much as Task 1. Rounding of the result is this application's choice. */
export const writingBand = (task1: number, task2: number) => nearestHalf((task1 + 2 * task2) / 3);

/** Mean of the four section bands. Ranges stay ranges. */
export function overallBand(parts: Range[]): Range | null {
  if (parts.length !== 4) return null;
  const mean = (k: "low" | "high") => nearestHalf(parts.reduce((n, p) => n + p[k], 0) / 4);
  return { low: mean("low"), high: mean("high") };
}
/** The assessment service refuses anything shorter. */
export const MIN_WORDS = 20;
