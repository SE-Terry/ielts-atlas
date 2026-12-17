/**
 * IELTS criteria as published in the official key assessment criteria and band descriptors
 * (catalogue: writing/speaking key assessment criteria, band descriptors updated May 2023;
 * scoring guidance). Bump RUBRIC_VERSION whenever this file or the descriptor source changes.
 */
export const RUBRIC_VERSION = "ielts-2023-05/atlas-1";

export type WritingTask = { module: "Academic" | "General Training"; task: 1 | 2 };

export const WRITING_CRITERIA = {
  1: ["task_achievement", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"],
  2: ["task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"],
} as const;
export const SPEAKING_CRITERIA = ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"] as const;

export const CRITERION_NAMES: Record<string, string> = {
  task_achievement: "Task Achievement",
  task_response: "Task Response",
  coherence_cohesion: "Coherence and Cohesion",
  lexical_resource: "Lexical Resource",
  grammatical_range_accuracy: "Grammatical Range and Accuracy",
  fluency_coherence: "Fluency and Coherence",
  pronunciation: "Pronunciation",
};

/** Task-specific points an examiner looks for (from the official criteria; not a template). */
export function taskFocus({ module, task }: WritingTask): string[] {
  if (task === 2)
    return [
      "Responds to every part of the question and keeps a clear position throughout.",
      "Develops and supports ideas with relevant explanation and examples.",
      "Organises ideas logically with clear progression and an appropriate conclusion.",
      "Do not require a memorised template, and do not reward unnecessarily complex vocabulary or inflated sentences.",
    ];
  if (module === "General Training")
    return [
      "Fulfils the purpose of the letter and covers every bullet point.",
      "Uses a tone and register suited to the recipient (formal, semi-formal or informal), with an appropriate opening and closing.",
      "Organises the letter clearly; do not apply essay requirements.",
    ];
  return [
    "Describes the visual accurately and selects the most important features and trends.",
    "Gives a clear overview of the main trends, differences or stages.",
    "Makes relevant comparisons and supports them with accurate figures where the visual gives them.",
    "Does not give opinions or reasons not shown in the visual; do not apply essay requirements.",
  ];
}

/** Whole and half bands only. */
export const isBand = (n: number) => n >= 0 && n <= 9 && Number.isInteger(n * 2);

/**
 * Task band from criterion bands: equal weighting, average (official). The official material
 * gives the rounding rule only for the overall score (to the nearest half band; .25 rounds up
 * to the next half band and .75 to the next whole band); it is applied here as an assumption,
 * and the unrounded average is kept alongside.
 */
export function taskBand(bands: number[]) {
  const average = bands.reduce((a, b) => a + b, 0) / bands.length;
  // Nearest half band; an exact tie (.25 or .75) rounds up, as the published rule says.
  const band = Math.floor(average * 2 + 0.5) / 2;
  return { average: Math.round(average * 1000) / 1000, band };
}
