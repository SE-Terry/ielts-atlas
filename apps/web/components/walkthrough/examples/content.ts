import type { AIPreferences, AssessmentDetail, Interview, PracticeDetail, PracticeSection, TutorStatus } from "@atlas/contracts";
import type { ComponentResult, ComponentSummary, ExamDetail, ExamResults } from "@atlas/contracts/exams";

/**
 * Invented practice for the example screens of the walkthrough. Nothing here comes from a test, a book or a learner.
 */
const ID = "example";
/** Two minutes of silence: the player needs a recording to show its length. */
const RECORDING = "/walkthrough-example.flac";
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const passage = `A garden on every roof

The first garden on the roof of Harbour Street car park was an accident. In 2011 the owner needed something heavy to stop a loose cover from blowing away, and a neighbour offered some boxes of soil. By the summer, tomatoes were growing in them.

Today forty families share the roof. Each family has one box and pays a small amount for water. There is no waiting list, because the group simply adds a box when somebody new asks. The council checked the building in 2015 and found that it can carry three times the present weight.

Not everything has been easy. Wind dries the soil quickly, so the plants need water twice a day in July. In the second year birds ate most of the fruit, until a school class made nets from old football goals.

Researchers from the local college have measured the temperature under the roof. On hot days the top floor of the car park is four degrees cooler than before. The college now helps three other buildings to plan their own gardens.`;

const reading: PracticeSection = {
  id: `${ID}-reading`,
  source: ID,
  asset: ID,
  area: "Academic Reading passage",
  page: 1,
  end_page: 1,
  audio: null,
  test_id: null,
  has_transcript: false,
  ready: true,
  passage,
  groups: [
    {
      id: `${ID}-tfng`,
      kind: "TFNG",
      first: 1,
      last: 4,
      instructions_and_items: `Do the following statements agree with the information in the text?
Choose TRUE, FALSE or NOT GIVEN.

1 The first boxes of soil were put on the roof to grow food.
2 New members have to wait before they get a box.
3 The roof is strong enough for more boxes.
4 Most of the gardeners live in Harbour Street.`,
      items: [1, 2, 3, 4].map((number) => ({ id: `r${number}`, number })),
    },
    {
      id: `${ID}-completion`,
      kind: "Sentence completion",
      first: 5,
      last: 6,
      instructions_and_items: `Complete the sentences. Choose ONE WORD ONLY from the text for each answer.

5 In July the plants need water twice a day because of the ______ .
6 A school class protected the fruit with ______ .`,
      items: [5, 6].map((number) => ({ id: `r${number}`, number })),
    },
  ],
};

const listening: PracticeSection = {
  ...reading,
  id: `${ID}-listening`,
  area: "Listening",
  audio: RECORDING,
  has_transcript: true,
  passage: `Riverside Library: new member

Name: Hannah 1 ______

Street: 14 2 ______ Road

Interested in: books about 3 ______

Can come on: 4 ______ evenings`,
  groups: [
    {
      id: `${ID}-form`,
      kind: "Form completion",
      first: 1,
      last: 4,
      instructions_and_items: "Complete the form. Write ONE WORD ONLY for each answer.",
      items: [1, 2, 3, 4].map((number) => ({ id: `l${number}`, number })),
    },
  ],
};

const session = (skill: PracticeDetail["skill"], minutes: number): PracticeDetail => ({
  id: ID,
  v: ID,
  skill,
  status: "in_progress",
  mode: "practice",
  seconds: null,
  started: ago(minutes),
  finished: null,
  selection: [{ id: ID, index: null }],
  diagnostic: false,
  content: [],
  submission: null,
});
const text = (value: string) => ({ kind: "text" as const, value });
const label = (value: string) => ({ kind: "boolean" as const, value });

export const readingPractice = (): PracticeDetail => ({
  ...session("reading", 6),
  content: [reading],
  submission: { payload: { kind: "objective", answers: { r1: label("FALSE"), r2: label("FALSE") } }, words: null, evaluation: "draft", result: null, updated: ago(1) },
});

export const listeningPractice = (): PracticeDetail => ({
  ...session("listening", 2),
  content: [listening],
  submission: { payload: { kind: "objective", answers: { l1: text("Marsh") } }, words: null, evaluation: "draft", result: null, updated: ago(1) },
});

const essay = `Many towns have to decide what to do with empty land. In my opinion, a park gives more to the people who live there than another shopping centre.

The main reason is health. A park is free, and people of every age can walk, play or simply rest in it. A shopping centre also has open space, but people usually go there to spend money.`;

export const writingPractice = (): PracticeDetail => ({
  ...session("writing", 14),
  content: [
    {
      id: ID,
      area: "Academic Writing Task 2",
      body: `Write about the following topic:

Some people think that empty land in towns should be used for parks. Others think that it is better to build shops on it.

Discuss both these views and give your own opinion.

Give reasons for your answer and include any relevant examples from your own knowledge or experience.`,
      questions: [],
      cue: null,
      asset: null,
      page: null,
    },
  ],
  submission: { payload: { kind: "written", responses: [essay] }, words: null, evaluation: "draft", result: null, updated: ago(1) },
});

export const speakingPractice = (): PracticeDetail => ({
  ...session("speaking", 1),
  content: [
    {
      id: ID,
      area: "Speaking Part 2",
      body: "",
      questions: [],
      cue: `Describe a place where you like to study.

You should say:
where it is
how often you go there
what you do there

and explain why you like to study in this place.`,
      asset: null,
      page: null,
    },
  ],
});

const detail = (id: string, given: string | null, answer: string, explanation: string | null, correct: boolean) => ({
  id,
  answer,
  explanation,
  normalized: answer.toLowerCase(),
  input: given === null ? null : /^[A-Z ]+$/.test(given) ? label(given) : text(given),
  rule: "exact",
  points: correct ? 1 : 0,
  correct,
});

export const finishedReading = (): PracticeDetail => ({
  ...session("reading", 26),
  status: "completed",
  finished: ago(4),
  content: [reading],
  submission: {
    payload: { kind: "objective", answers: {} },
    words: null,
    evaluation: "scored",
    result: {
      version: 1,
      raw: 4,
      maximum: 6,
      details: [
        detail("r1", "FALSE", "FALSE", "The owner needed something heavy to hold a loose cover. The vegetables came later.", true),
        detail("r2", "FALSE", "FALSE", null, true),
        detail("r3", "TRUE", "TRUE", null, true),
        detail("r4", "FALSE", "NOT GIVEN", "The text says that forty families share the roof. It does not say where they live, so the answer cannot be FALSE.", false),
        detail("r5", "wind", "wind", null, true),
        detail("r6", null, "nets", null, false),
      ],
      transcripts: [],
    },
    updated: ago(4),
  },
});

export const interview = (): Interview => {
  const part = { cue: null, seconds: 300, prepare: 0, recording: null, assessment: null, coaching: null };
  return {
    id: ID,
    mode: "guided",
    topic: "Your home town",
    practice: ID,
    part: 1,
    question: 1,
    phase: "ask",
    revision: 1,
    prepareLeft: null,
    created: ago(1),
    finished: null,
    parts: [
      {
        ...part,
        part: 1,
        ordinal: 0,
        questions: ["Where is your home town?", "What do you like most about it?", "Has it changed much since you were a child?"],
        coaching: {
          aim: "Answer in two or three sentences: a direct answer, then a reason or an example.",
          tips: ["Speak about yourself. There is no correct answer.", "If you do not understand a question, ask the examiner to repeat it."],
          phrases: ["What I like most is …", "It is well known for …"],
          followups: ["Would you like to live there in the future?", "Is it a good place for young people?", "What would you change there?"],
          modules: [],
          limit: null,
        },
      },
      { ...part, part: 2, ordinal: 1, questions: [], cue: "Describe a street you know well.", seconds: 120, prepare: 60 },
      { ...part, part: 3, ordinal: 2, questions: ["Why do many people move to large towns?"] },
    ],
  };
};

const component = (position: number, skill: ComponentSummary["skill"], minutes: number, info: string, status: ComponentSummary["status"]): ComponentSummary => ({
  position,
  skill,
  status,
  provenance: "certified_paper",
  title: "",
  detail: info,
  seconds: minutes * 60,
  remaining: null,
  repeat: false,
});
const exam = (status: ComponentSummary["status"]): ExamDetail => ({
  id: ID,
  module: "Academic",
  kind: "full",
  tier: "exam",
  timing: "strict",
  status: status === "waiting" ? "ready" : "completed",
  title: "Full Academic mock",
  seed: ID,
  created: ago(180),
  started: status === "waiting" ? null : ago(175),
  finished: status === "waiting" ? null : ago(5),
  components: [
    component(1, "listening", 32, "4 parts, 40 questions, 32 min", status),
    component(2, "reading", 60, "3 passages, 40 questions, 60 min", status),
    component(3, "writing", 60, "2 tasks, 60 min", status),
    component(4, "speaking", 14, "3 parts, 14 min", status),
  ],
  notes: [],
  active: null,
  results: null,
});
export const examBefore = () => exam("waiting");

const result = (position: number, skill: ComponentResult["skill"], minutes: number, allowed: number, low: number, high: number): ComponentResult => ({
  position,
  skill,
  status: "submitted",
  provenance: "certified_paper",
  practice: null,
  seconds: minutes * 60,
  allowed: allowed * 60,
  withheld: false,
  objective: null,
  productive: null,
  content: null,
  band: { low, high },
  bandNote: "An estimate from your answers.",
});
const scored = (raw: number, types: [string, number, number][]): ComponentResult["objective"] => ({
  raw,
  maximum: 40,
  unanswered: 1,
  types: types.map(([name, correct, total]) => ({ type: name, name, correct, total })),
  details: [],
  transcripts: [],
});
const waiting = { assessment: null, band: null, recording: null, seconds: null, words: null };
export const examAfter = (): { exam: ExamDetail; results: ExamResults } => {
  const results: ExamResults = {
    components: [
      { ...result(1, "listening", 32, 32, 6.5, 7), objective: scored(29, [["Form completion", 9, 10], ["Multiple choice", 6, 10], ["Matching", 7, 10], ["Note completion", 7, 10]]) },
      { ...result(2, "reading", 58, 60, 6, 6.5), objective: scored(26, [["True / False / Not Given", 5, 10], ["Matching headings", 6, 10], ["Sentence completion", 8, 10], ["Multiple choice", 7, 10]]) },
      {
        ...result(3, "writing", 60, 60, 6, 6),
        productive: {
          responses: ["", ""],
          items: [
            { ...waiting, ordinal: 0, label: "Task 1", state: "done", band: 6, words: 171 },
            { ...waiting, ordinal: 1, label: "Task 2", state: "done", band: 6, words: 268 },
          ],
          criteria: [
            { criterion: "task", name: "Task Achievement and Task Response", band: 6 },
            { criterion: "coherence_cohesion", name: "Coherence and Cohesion", band: 6 },
            { criterion: "lexical_resource", name: "Lexical Resource", band: 6.5 },
            { criterion: "grammatical_range_accuracy", name: "Grammatical Range and Accuracy", band: 5.5 },
          ],
        },
      },
      {
        ...result(4, "speaking", 13, 14, 6, 6),
        band: null,
        bandNote: "Your recordings are still being assessed.",
        productive: {
          responses: ["", "", ""],
          items: [0, 1, 2].map((ordinal) => ({ ...waiting, ordinal, label: `Part ${ordinal + 1}`, state: ordinal ? ("waiting" as const) : ("running" as const), seconds: 210 })),
          criteria: [],
        },
      },
    ],
    overall: null,
    overallState: "pending",
    overallNote: "You get an estimate for the whole test when Speaking is ready.",
    assess: {
      available: true,
      requested: true,
      total: 5,
      done: 2,
      running: 1,
      waiting: 2,
      minutes: [6, 15],
      note: null,
      capacity: { writing: true, speaking: true, limit: 10, used: 3, reserved: 2, remaining: 5, maxPending: 2, nextFree: null, ahead: 0, minutes: { writing: [2, 5], speaking: [2, 5] }, cloud: "ready", geminiPause: null },
    },
    recommendations: [
      { skill: "reading", href: "/reading", text: "True / False / Not Given: 5 of 10 correct. Practise this type next." },
      { skill: "listening", href: "/listening", text: "Multiple choice: 6 of 10 correct. Listen for words with the same meaning." },
    ],
  };
  return { exam: { ...exam("submitted"), results }, results };
};

const answer = `Many towns have to decide what to do with empty land. In my opinion, a park give more to the people who live there than another shopping centre.

The main reason is health. A park is free, and people of every age can walk, play or simply rest in it. A shopping centre also has open space, but peoples usually go there to spend money.

On the other hand, shops bring works to a town. Young people often find their first job there. However, many towns already have shops which are empty.`;
const note = (category: string, quote: string, suggestion: string, explanation: string, severity: "minor" | "moderate") => ({
  category,
  quote,
  suggestion,
  explanation,
  severity,
  start: answer.indexOf(quote),
  end: answer.indexOf(quote) + quote.length,
  from: ["gemini", "local"],
});
const criterion = (id: string, band: number, gemini: number, local: number, basis: string) => ({
  criterion: id,
  band,
  agreement: gemini === local ? "agreed" : "resolved",
  basis,
  providerBands: { gemini, local },
});
export const assessment = (): AssessmentDetail => ({
  id: ID,
  session: ID,
  skill: "writing",
  mode: "dual",
  status: "completed",
  created: ago(12),
  finished: ago(3),
  question: "Some people think that empty land in towns should be used for parks.",
  area: "Academic Writing Task 2",
  estimatedTaskBand: 6,
  response: answer,
  words: 262,
  rubricVersion: ID,
  promptVersion: ID,
  runs: (["gemini", "local"] as const).map((provider) => ({ role: `review:${provider}`, provider, status: "completed", attempts: 1, model: null, started: ago(11), finished: ago(6) })),
  events: [],
  expectedMinutes: [5, 15],
  retryable: false,
  cancellable: false,
  audio: null,
  result: {
    dual: true,
    estimatedTaskBand: 6,
    bandAverage: 6,
    task: { module: "Academic", task: 2 },
    summary: "You answer the question and your opinion is clear from the start. The second view needs more support, and small grammar mistakes return in several sentences.",
    priorities: [
      "Give the other view its own paragraph with one clear example.",
      "Check the ending of the verb after he, she, it and singular nouns.",
      "Learn which nouns have no plural form, for example “work”.",
    ],
    criteria: [
      criterion("task_response", 6, 6, 6, "Both views are there, but the view about shops has only one supporting idea."),
      criterion("coherence_cohesion", 6, 6, 6, "Clear paragraphs. Some sentences begin with the same linking words."),
      criterion("lexical_resource", 6.5, 7, 6, "Good words for the topic, with a few mistakes in form."),
      criterion("grammatical_range_accuracy", 5.5, 5, 6, "Longer sentences are tried. Agreement mistakes are frequent."),
    ],
    annotations: [
      note("grammar", "a park give", "a park gives", "A singular noun needs a verb with -s.", "moderate"),
      note("grammar", "peoples", "people", "“People” is already plural.", "minor"),
      note("vocabulary", "bring works to a town", "bring jobs to a town", "“Work” in this meaning has no plural. Use “jobs”.", "moderate"),
    ],
    limitations: ["This is an invented example, so it is not an estimate of a real answer."],
  },
});

/** What the screens ask the server. `companion` off keeps every button of the tutor out of the examples. */
export const answers = (): [readonly unknown[], unknown][] => [
  [
    ["ai", "preferences"],
    {
      mode: "dual",
      cloudConsent: true,
      tutorConsent: true,
      consentVersion: null,
      consentAt: null,
      currentConsentVersion: ID,
      providers: { gemini: true, local: true },
      geminiPause: null,
      enabled: true,
      speakingAudio: true,
      audioConsent: true,
      audioConsentAt: null,
      currentAudioConsentVersion: ID,
      speaking: { cloudAudio: true, localOnly: true, expectedMinutes: [2, 5] },
      tutor: false,
    } satisfies Partial<AIPreferences>,
  ],
  [["tutor", "status"], { enabled: false, available: false, companion: false, exam: false, route: null, geminiPause: null, waiting: 0, remaining: 0 } as Partial<TutorStatus>],
  [["recordings", ID], []],
  [["interview", ID], interview()],
];
export const EXAMPLE = ID;
