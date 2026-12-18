// Measurements for the synthetic Speaking benchmark transcript, in the same shape as
// packages/ai/speech.ts produces from a recording. Pause figures are fixed, stated values
// (there is no audio); word figures come from the transcript like the real measurement.
import { MEASUREMENT_VERSION } from "../../packages/ai/speech";

export function measureText(transcript: string, durationSeconds: number) {
  const words = transcript.match(/[\p{L}'’-]+/gu) ?? [];
  const lower = words.map((w) => w.toLowerCase());
  const fillers = lower.filter((w) => ["um", "uh", "er", "erm", "uhm", "hmm", "ah"].includes(w)).length;
  let repetitions = 0;
  for (let i = 1; i < lower.length; i++) if (lower[i] === lower[i - 1] && lower[i].length > 1) repetitions++;
  const speaking = durationSeconds - 14;
  return {
    version: MEASUREMENT_VERSION,
    durationSeconds,
    speakingSeconds: speaking,
    pauses: 21,
    longPauses: 4,
    longestPauseSeconds: 1.8,
    meanPauseSeconds: 0.67,
    words: words.length,
    wordsPerMinute: Math.round((words.length / speaking) * 60),
    fillers,
    immediateRepetitions: repetitions,
    limitations: [
      "Pauses are detected from loudness only: noise can hide them and quiet speech can be counted as a pause.",
      "Word counts, speech rate and fillers come from the machine transcript and inherit its errors.",
      "A pause is not necessarily a hesitation; thinking time is normal in conversation.",
    ],
  };
}
