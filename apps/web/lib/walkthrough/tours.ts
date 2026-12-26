/**
 * The walkthrough as data: sections of short tours, one tour for each learner screen.
 *
 * `at` names an element in the pages: `data-tour="…"`. The first one that can be seen is lit. `or` names other
 * elements with their own words, for a phone or for a page that is still empty. A step whose element is not
 * on the screen is left out, so the count a learner sees is always the number of steps they get.
 *
 * To add a step: put `data-tour` on the element, add the step here. `test/walkthrough.test.ts` checks both.
 */

/** Parts of Atlas that can be switched off on the server. */
export type Feature = "tutor" | "speakingAudio";
export type Target = { at: string; title?: string; text?: string };
export type Step = {
  at: string;
  title: string;
  text: string;
  or?: Target[];
  /** Press this first when it can be seen: a tab of an example screen that shows the element on a phone. */
  press?: string;
};
export type Get = <T>(path: string) => Promise<T>;
export type Tour = {
  id: string;
  title: string;
  /** What the learner knows after it, on the Walkthrough screen. */
  about: string;
  /** Addresses this tour explains. `*` is one part of an address, for example a question's id. */
  pages: string[];
  /** Finds a real item to open. Without it, the first of `pages` is opened. */
  find?: { path: (get: Get) => Promise<string | null | undefined>; none: string };
  steps: Step[];
  needs?: Feature;
  /** The screen is an example with invented text. */
  example?: true;
};
export type Section = { id: string; title: string; about: string; tours: Tour[] };

type Row = { id: string };
type Book = { id: string; resources: { pages: number[] }[] };
type Learn = { courses: Row[]; sessions: { id: string; active: boolean }[] };
const first = (path: string, page: string, none: string): Tour["find"] => ({
  path: async (get) => {
    const [row] = await get<Row[]>(path);
    return row && `${page}/${row.id}`;
  },
  none,
});
const example = (id: string) => `/walkthrough/example/${id}`;

/** The tour a new learner sees once, by itself. */
export const FIRST = "first-steps";

const saveStep: Step = {
  at: "save",
  title: "Save",
  text: "Keep it for later. Everything you save is listed under Resources, Saved.",
};
const planTabs: Step = {
  at: "plan-nav",
  title: "The study plan pages",
  text: "Today, the roadmap, the weekly review, readiness and the settings of your plan are next to each other here.",
};

export const SECTIONS: Section[] = [
  {
    id: "start",
    title: "Start here",
    about: "The basics: your first page and how to get around.",
    tours: [
      {
        id: FIRST,
        title: "First steps",
        about: "The first things to know about Atlas.",
        pages: ["/"],
        steps: [
          {
            at: "passport",
            title: "Welcome. This is your page",
            text: "Add the band you want and your exam date first. Atlas then shows the days that are left and can plan your weeks.",
          },
          {
            at: "next-entry",
            title: "Your next step",
            text: "When you are not sure what to do, look here. It offers one thing: a skill to try, words to review, or practice you left open.",
          },
          {
            at: "nav-study",
            title: "Choose a skill",
            text: "Writing, Speaking, Reading, Listening and Vocabulary. Open one, choose a task and start. Exams has full mock tests for later.",
            or: [{ at: "nav-tabs", text: "Writing, Speaking, Reading, Listening and Vocabulary. Open one, choose a task and start." }],
          },
          {
            at: "plan-invite",
            title: "A study plan, if you want one",
            text: "Answer a few short questions and Atlas suggests what to study each day. You can skip this: every page is open without a plan.",
          },
          {
            at: "nav-resources",
            title: "Books, courses and guides",
            text: "Textbooks, courses with lessons, and the Library with the official band descriptors are in this menu.",
          },
          {
            at: "nav-you",
            title: "More help is here",
            text: "Open You, then Walkthrough, for a short tour of every screen. Your history, progress and settings are here too.",
            or: [
              {
                at: "nav-menu",
                text: "This menu has everything else: exams, textbooks, courses, your history and your settings. Open Walkthrough in it for a short tour of every screen.",
              },
            ],
          },
        ],
      },
      {
        id: "overview",
        title: "Overview",
        about: "Your first page: where you are and what to do next.",
        pages: ["/"],
        steps: [
          {
            at: "passport",
            title: "Your details",
            text: "Your target, the days to your exam, the sessions of this week and the words that are due. Select a value to change it or to see more.",
          },
          {
            at: "next-entry",
            title: "Your next step",
            text: "Open practice comes first, then words that are due, then the skill you practised least. With a study plan, it shows today's plan.",
          },
          {
            at: "stamps",
            title: "Visa pages",
            text: "One stamp for each skill. A skill gets its stamp when you complete practice in it. The number shows how much material is ready.",
          },
          {
            at: "bank",
            title: "Question bank",
            text: "All the material by skill and part. Select a line to open that list with the filter already set.",
          },
          {
            at: "overview-due",
            title: "Words due",
            text: "The words from your review deck that come back today. A few minutes each day is enough.",
          },
          {
            at: "overview-recent",
            title: "Recent practice",
            text: "Your last sessions. Open one to go on with it or to see your answers again.",
          },
        ],
      },
      {
        id: "menus",
        title: "Menus and notifications",
        about: "Where each page is, and where messages arrive.",
        pages: ["/"],
        steps: [
          {
            at: "nav-study",
            title: "The skills",
            text: "What you practise is always at the top. The number beside Vocabulary is the words due today.",
            or: [{ at: "nav-tabs", text: "What you practise is always at the bottom of the screen. The number on Vocabulary is the words due today." }],
          },
          {
            at: "nav-resources",
            title: "Resources",
            text: "What you read and keep: Textbooks, Courses, your Workbook, the Library, and the things you saved.",
          },
          {
            at: "nav-you",
            title: "You",
            text: "Your own record: study plan, AI feedback, history, progress and settings. This walkthrough is here too.",
          },
          {
            at: "nav-bell",
            title: "Notifications",
            text: "AI feedback takes some minutes. You can do other things, and a number appears here when it is ready.",
          },
          {
            at: "nav-account",
            title: "Your account",
            text: "Shows who is signed in. Sign out here when you share the computer.",
            or: [
              {
                at: "nav-menu",
                title: "The full menu",
                text: "All pages in one list: skills, resources and your own record. At the end you can sign out.",
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "skills",
    title: "Four skills",
    about: "How to find a task in Writing, Speaking, Reading and Listening.",
    tours: [
      {
        id: "writing",
        title: "Writing",
        about: "Find a Task 1 or Task 2 question.",
        pages: ["/writing"],
        steps: [
          {
            at: "filters",
            title: "Find a question",
            text: "Search for a word, or choose the module, the task, a theme or a type of question.",
            or: [{ at: "empty" }],
          },
          {
            at: "more-filters",
            title: "Filters",
            text: "Module, task, theme and type of question are behind this button. The number shows how many filters are on.",
          },
          {
            at: "samples-only",
            title: "Questions with samples",
            text: "Tick this to see only questions that have a sample answer marked by an examiner.",
          },
          {
            at: "row",
            title: "One question",
            text: "The mark at the left shows the task. Select the title to read the whole question. Nothing starts yet.",
          },
          saveStep,
          {
            at: "pager",
            title: "More questions",
            text: "The list shows 20 at a time. Go on to the next page here.",
          },
        ],
      },
      {
        id: "writing-task",
        title: "A Writing question",
        about: "Read the task, start it, compare with samples.",
        pages: ["/writing/*"],
        find: first("writing/questions?limit=1&samples=true", "/writing", "There is no Writing question to show yet."),
        steps: [
          {
            at: "task",
            title: "The task",
            text: "Read it here as long as you like. The time and the number of words you need are below it.",
          },
          {
            at: "start",
            title: "Start",
            text: "Start practice has no limit. Under test conditions the clock runs and your answer is handed in when the time ends. If you started before, you can go on here.",
          },
          {
            at: "facts",
            title: "About this question",
            text: "Its type and themes. Select a theme to see other questions about it.",
          },
          {
            at: "samples",
            title: "Sample answers",
            text: "Answers marked by an examiner, when there are any. Write your own answer first, then compare.",
          },
          {
            at: "assess",
            title: "How it is marked",
            text: "The official band descriptors: what an examiner looks for at each band.",
          },
        ],
      },
      {
        id: "speaking",
        title: "Speaking",
        about: "Questions for Part 1, 2 and 3, and a full test.",
        pages: ["/speaking"],
        steps: [
          {
            at: "page-actions",
            title: "Practise a full test",
            text: "Atlas chooses one question from each part and opens them together.",
          },
          {
            at: "examiner-invite",
            title: "Practise with an examiner",
            text: "All three parts in order. The questions are read aloud, and you record your answers.",
          },
          {
            at: "by-topic",
            title: "Three parts on one topic",
            text: "Choose a topic and practise all three parts with questions about it.",
          },
          {
            at: "filters",
            title: "Find a question",
            text: "Search for a word, or show one part only.",
          },
          {
            at: "row",
            title: "One set of questions",
            text: "Select it to read the questions or the cue card before you start.",
          },
        ],
      },
      {
        id: "speaking-topic",
        title: "A Speaking topic",
        about: "Practise all its questions, or only one.",
        pages: ["/speaking/*"],
        find: first("speaking/questions?part=1&limit=1", "/speaking", "There is no Speaking question to show yet."),
        steps: [
          {
            at: "questions",
            title: "The questions",
            text: "Read them first. In the real test you hear each question once and answer in two or three sentences.",
            or: [
              {
                at: "cue-card",
                title: "The cue card",
                text: "This is Part 2. You have one minute to prepare and then speak for up to two minutes.",
              },
            ],
          },
          {
            at: "speak-one",
            title: "One question",
            text: "Short of time? Practise only this question.",
          },
          {
            at: "page-actions",
            title: "All of them",
            text: "Save the topic for later, or start practice with all its questions.",
          },
        ],
      },
      {
        id: "examiner",
        title: "Speaking examiner",
        about: "Set up a whole interview, with or without help.",
        pages: ["/speaking/examiner"],
        needs: "speakingAudio",
        steps: [
          {
            at: "examiner-modes",
            title: "With help or without",
            text: "Guided practice shows useful phrases and lets you record again. The mock interview is like the test: no help, one recording for each part.",
          },
          {
            at: "examiner-topic",
            title: "The topic",
            text: "Choose one, or let the examiner choose. In the real test you do not know it before.",
          },
          {
            at: "examiner-start",
            title: "Start the interview",
            text: "It takes about 11 to 14 minutes. You can leave and go on later. The microphone stays off until you press Start recording.",
          },
          {
            at: "examiner-know",
            title: "Good to know",
            text: "Your recordings are private and you can delete them. The examiner keeps the order and the time. It does not listen or react.",
          },
          {
            at: "examiner-past",
            title: "Your last interviews",
            text: "Open one to hear your answers again and to ask for feedback.",
          },
        ],
      },
      {
        id: "reading",
        title: "Reading",
        about: "Whole papers and single passages.",
        pages: ["/reading"],
        steps: [
          {
            at: "reading-filters",
            title: "Module and question type",
            text: "Show only Academic or General Training, or only one type of question, for example headings.",
          },
          {
            at: "paper",
            title: "A paper",
            text: "Whole paper is three passages in one sitting, 60 minutes. You can also take one passage at a time.",
          },
          {
            at: "single-passages",
            title: "Single passages",
            text: "Shorter practice by type of question. Good when you have 20 minutes.",
          },
          saveStep,
        ],
      },
      {
        id: "reading-paper",
        title: "A Reading paper",
        about: "See what is in it before you start.",
        pages: ["/reading/*"],
        find: {
          path: async (get) => {
            const papers = await get<(Row & { complete: boolean })[]>("reading/tests?limit=100");
            const row = papers.find((p) => p.complete) ?? papers[0] ?? (await get<Row[]>("reading/passages?limit=1"))[0];
            return row && `/reading/${row.id}`;
          },
          none: "There is no Reading paper to show yet.",
        },
        steps: [
          {
            at: "outline",
            title: "What is in it",
            text: "How many questions, and which types. The text stays hidden until you start, as in the test.",
          },
          {
            at: "start",
            title: "Start",
            text: "Practice lets you go on after the time. Under test conditions your answers are handed in when the time ends.",
          },
          saveStep,
        ],
      },
      {
        id: "listening",
        title: "Listening",
        about: "Recordings with their question pages.",
        pages: ["/listening"],
        steps: [
          {
            at: "listening-filter",
            title: "Question type",
            text: "Show only recordings with one type of question, for example form completion.",
          },
          {
            at: "row",
            title: "One exercise",
            text: "The line says how many answers it needs, the types of question, and whether you can read the transcript afterwards.",
          },
          saveStep,
        ],
      },
      {
        id: "listening-exercise",
        title: "A Listening exercise",
        about: "What to expect before you press play.",
        pages: ["/listening/*"],
        find: {
          path: async (get) => {
            const rows = await get<(Row & { ready: boolean })[]>("listening/exercises?limit=100");
            const row = rows.find((r) => r.ready) ?? rows[0];
            return row && `/listening/${row.id}`;
          },
          none: "There is no Listening exercise to show yet.",
        },
        steps: [
          {
            at: "outline",
            title: "What is in it",
            text: "The number of questions and their types.",
          },
          {
            at: "start",
            title: "Start",
            text: "In practice you can stop the recording and hear a part again. Under test conditions it plays once, as in the real test.",
          },
          saveStep,
        ],
      },
    ],
  },
  {
    id: "practice",
    title: "Practice screens",
    about: "What you see after you press Start. These are examples: nothing is saved.",
    tours: [
      {
        id: "reading-test",
        title: "The Reading screen",
        about: "Text at one side, questions at the other, like the computer test.",
        pages: [example("reading-test")],
        example: true,
        steps: [
          {
            at: "exam-clock",
            title: "The time",
            text: "How long you have worked and the time you should need. In practice nothing happens when it passes.",
          },
          {
            at: "exam-passage",
            press: "exam-tab-source",
            title: "The text",
            text: "Select words with the mouse or your finger to highlight them or to add a note, as in the real test. Printed pages, where a test has them, are one sheet to scroll.",
          },
          {
            at: "exam-questions",
            press: "exam-tab-questions",
            title: "The questions",
            text: "Type or choose your answers here. They are saved while you work, so you can stop and come back.",
          },
          {
            at: "exam-nav",
            title: "All question numbers",
            text: "Select a number to go to that question. A line under the number means you have answered it.",
          },
          {
            at: "exam-flag",
            title: "Review",
            text: "Not sure? Tick this. The number becomes round, so you find the question again before you finish.",
          },
          {
            at: "exam-finish",
            title: "Submit",
            text: "Atlas asks you once more, then marks your answers and shows the correct ones.",
          },
        ],
      },
      {
        id: "listening-test",
        title: "The Listening screen",
        about: "The recording, the questions and the volume.",
        pages: [example("listening-test")],
        example: true,
        steps: [
          {
            at: "exam-audio",
            title: "The recording",
            text: "In practice you can stop, go back five seconds and change the speed. Under test conditions it plays once and cannot be stopped.",
          },
          {
            at: "exam-questions",
            press: "exam-tab-questions",
            title: "The questions",
            text: "Read them before you press play. Write your answers while you listen.",
          },
          {
            at: "exam-tools",
            title: "Volume, notes and help",
            text: "Change the volume, open your notes, or change the size and colours of the text. Help explains the screen again.",
          },
          {
            at: "exam-finish",
            title: "Submit",
            text: "After you submit you see the correct answers and, when there is one, the transcript.",
          },
        ],
      },
      {
        id: "writing-test",
        title: "The Writing screen",
        about: "The task, your answer and the number of words.",
        pages: [example("writing-test")],
        example: true,
        steps: [
          {
            at: "exam-banner",
            title: "What you must do",
            text: "The time to spend and the smallest number of words for this task.",
          },
          {
            at: "exam-task",
            press: "exam-tab-task",
            title: "The task",
            text: "It stays beside your answer, so you can check it again while you write.",
          },
          {
            at: "exam-essay",
            press: "exam-tab-essay",
            title: "Your answer",
            text: "Write here. There is no spell check, as in the computer test. Your text is saved while you write.",
          },
          {
            at: "exam-words",
            press: "exam-tab-essay",
            title: "Word count",
            text: "Shows how many words you still need. Too few words costs marks.",
          },
          {
            at: "exam-finish",
            title: "Submit",
            text: "You cannot change the answer afterwards. Then you can ask for AI feedback on it.",
          },
        ],
      },
      {
        id: "speaking-test",
        title: "The Speaking screen",
        about: "The cue card, the timers and your recording.",
        pages: [example("speaking-test")],
        example: true,
        steps: [
          {
            at: "speak-prompt",
            title: "The cue card",
            text: "In Part 2 you talk about one topic. Cover every point on the card.",
          },
          {
            at: "speak-timers",
            title: "Two timers",
            text: "One minute to prepare and two minutes to speak. Start them yourself.",
          },
          {
            at: "speak-record",
            title: "Record your answer",
            text: "Your browser asks to use the microphone. Listen first, then save. Nothing is sent before you save.",
          },
          {
            at: "speak-notes",
            title: "Your notes",
            text: "Write key words while you prepare. You can also write the answer here and not record.",
          },
          {
            at: "exam-finish",
            title: "Finish practice",
            text: "Keeps your notes and recordings in your history. Speaking gets no band by itself: you can ask for feedback.",
          },
        ],
      },
      {
        id: "interview",
        title: "An interview with the examiner",
        about: "How the questions and your recording go together.",
        pages: [example("interview")],
        needs: "speakingAudio",
        example: true,
        steps: [
          {
            at: "room-parts",
            title: "Three parts",
            text: "Shows the part you are in and the parts you have already recorded.",
          },
          {
            at: "room-question",
            title: "The question",
            text: "It is read aloud by your own device and is always here as text. You can hear it again.",
          },
          {
            at: "room-answer",
            title: "Your answer",
            text: "Start recording, answer, then go to the next question. One recording holds the whole part.",
          },
          {
            at: "room-help",
            title: "Help beside you",
            text: "Only in guided practice: what the part asks for, useful phrases and questions the examiner could ask next.",
          },
        ],
      },
      {
        id: "results",
        title: "Your results",
        about: "Read your score and learn from the mistakes.",
        pages: [example("results")],
        example: true,
        steps: [
          {
            at: "score",
            title: "Your score",
            text: "Correct, incorrect and unanswered. Atlas does not turn a practice score into a band.",
          },
          {
            at: "answers",
            title: "Every answer",
            text: "Your answer beside the accepted one. Look for the type of question you often miss.",
          },
          {
            at: "answer-why",
            title: "Why it is so",
            text: "Many answers have an explanation. Read it with the text open below.",
          },
          {
            at: "results-source",
            title: "The text again",
            text: "Find the sentence that gives the answer. This is where you learn most.",
          },
        ],
      },
    ],
  },
  {
    id: "exams",
    title: "Mock exams",
    about: "Whole tests with the timing of the real one.",
    tours: [
      {
        id: "exams",
        title: "Exams",
        about: "Choose a full mock, one skill or your own set.",
        pages: ["/exams"],
        steps: [
          {
            at: "exam-full",
            title: "Full Academic mock",
            text: "Four sections in the order of the real test. The bars show how long each one is.",
          },
          {
            at: "exam-tier",
            title: "Test conditions or Practice",
            text: "Test conditions uses checked papers and gives band estimates. Practice uses other material and gives no bands.",
          },
          {
            at: "exam-one",
            title: "One skill",
            text: "Take only Listening, Reading, Writing or Speaking. Set up shows you the rules first. The clock does not start yet.",
          },
          {
            at: "exam-combine",
            title: "Your own combination",
            text: "Choose two or three skills. They run in test order.",
          },
          {
            at: "exam-types",
            title: "One question type",
            text: "Many questions of one kind, with or without a time limit. Good for a type you find hard.",
          },
          {
            at: "exam-taken",
            title: "Taken before",
            text: "Your finished exams and their results stay here.",
          },
        ],
      },
      {
        id: "exam-lobby",
        title: "Before an exam starts",
        about: "The order, the rules and the start button.",
        pages: [example("exam-lobby")],
        example: true,
        steps: [
          {
            at: "order",
            title: "Running order",
            text: "The sections of your exam. You come back here between them, so you can take a short break.",
          },
          {
            at: "exam-rules",
            title: "The rules",
            text: "Read what is different from practice. The clock runs on the server: it goes on when you close the page.",
          },
          {
            at: "exam-start",
            title: "Start, or not today",
            text: "The time starts when you press Start. Check your sound first. You can also cancel here and lose nothing.",
          },
        ],
      },
      {
        id: "exam-results",
        title: "Exam results",
        about: "Bands, AI estimates and what to work on.",
        pages: [example("exam-results")],
        example: true,
        steps: [
          {
            at: "outcome",
            title: "Your result",
            text: "One line for each skill. Reading and Listening are marked at once. All bands are estimates by Atlas, not official results.",
          },
          {
            at: "exam-assess",
            title: "Writing and Speaking",
            text: "AI reads these answers after the exam. It takes some minutes, and you are told when it is ready.",
          },
          {
            at: "exam-next",
            title: "What to work on next",
            text: "Suggestions from your own answers, with a button that opens the right practice.",
          },
          {
            at: "exam-section",
            title: "Each section",
            text: "Open a section to see every answer, or your text and its feedback.",
          },
        ],
      },
    ],
  },
  {
    id: "vocabulary",
    title: "Vocabulary",
    about: "Find words, look them up and remember them.",
    tours: [
      {
        id: "vocabulary",
        title: "Explorer",
        about: "Find words by level or topic and add them to your deck.",
        pages: ["/vocabulary"],
        steps: [
          {
            at: "vocab-nav",
            title: "Four pages",
            text: "Explorer finds words, Review asks you for them, Your deck lists them, and Dictionary explains them.",
          },
          {
            at: "filters",
            title: "Find words",
            text: "Search, or choose a level from B1 to C2, a topic or a part of speech. If a word is not in the list, you can add it yourself.",
          },
          {
            at: "word-row",
            title: "One word",
            text: "Select the word to see its meaning, its forms and the Vietnamese.",
          },
          {
            at: "word-add",
            title: "Add",
            text: "Puts the word in your review deck. Atlas asks you for it again on the right day.",
          },
        ],
      },
      {
        id: "word",
        title: "A word",
        about: "Meaning, Vietnamese, pronunciation and use.",
        pages: ["/vocabulary/*"],
        find: first("vocabulary?limit=1&definition=true&pronunciation=true", "/vocabulary", "There is no word to show yet."),
        steps: [
          {
            at: "page-actions",
            title: "Learn it or keep it",
            text: "Add the word to your review deck, or take it out again. A word you added yourself can also be changed or deleted here.",
          },
          {
            at: "word-block",
            title: "Vietnamese and simple meaning",
            text: "A short explanation in easy English, with the Vietnamese and a link to the Cambridge Dictionary. Select any word on other pages to see the same.",
          },
          {
            at: "senses",
            title: "All meanings",
            text: "The dictionary meanings with examples. The label says how sure the match with the word list is.",
          },
          {
            at: "word-forms",
            title: "Pronunciation and forms",
            text: "How to say it, and its other forms, for example the past tense.",
          },
          {
            at: "word-usage",
            title: "In IELTS questions",
            text: "Real questions that use this word. Open one to practise it.",
          },
        ],
      },
      {
        id: "vocabulary-review",
        title: "Review",
        about: "Flashcards that come back on the right day.",
        pages: ["/vocabulary/review"],
        steps: [
          {
            at: "flashcard",
            title: "Remember first",
            text: "Try to say the meaning before you look. That is what makes you remember it.",
            or: [
              {
                at: "empty",
                title: "Nothing due now",
                text: "When you have added words, the ones to review today appear here as cards.",
              },
            ],
          },
          {
            at: "flash-reveal",
            title: "Show the meaning",
            text: "Then say how well you knew it: 1 to 4. Easy words come back later, hard ones sooner.",
          },
          {
            at: "vocab-nav",
            title: "Words due",
            text: "The number beside Review tells you how many cards wait for you.",
          },
        ],
      },
      {
        id: "deck",
        title: "Your deck",
        about: "All the words you are learning.",
        pages: ["/vocabulary/deck"],
        steps: [
          {
            at: "deck-row",
            title: "One word in your deck",
            text: "The day it comes back, and how often you have reviewed it.",
            or: [
              {
                at: "empty",
                title: "Your deck is empty",
                text: "Words you add appear here, ordered by the day they come back.",
              },
            ],
          },
          {
            at: "deck-pause",
            title: "Pause a word",
            text: "You know it well, or do not need it? Pause it. You can take it back at any time.",
          },
          {
            at: "page-actions",
            title: "Words of your own",
            text: "Add any word you want to learn, also one that Atlas does not have. Only you can see it.",
          },
          {
            at: "vocab-nav",
            title: "Add more",
            text: "Go to Explorer to find words, or to Review when some are due.",
          },
        ],
      },
      {
        id: "dictionary",
        title: "Dictionary",
        about: "Look up a word or find one from its meaning.",
        pages: ["/vocabulary/dictionary"],
        steps: [
          {
            at: "dictionary-search",
            title: "Search in two ways",
            text: "Type a word to see what it means. Or type an idea, for example “reduce gradually”, to find words for it.",
          },
          {
            at: "dictionary-results",
            title: "The answer",
            text: "Meanings and examples appear here. For one word you also see the Vietnamese, and you can add it to your words.",
          },
          {
            at: "vocab-nav",
            title: "Faster than this page",
            text: "On most pages you can select a word where you read it. Its meaning then opens beside it.",
          },
        ],
      },
    ],
  },
  {
    id: "books",
    title: "Textbooks and courses",
    about: "Study from a book, or follow lessons step by step.",
    tours: [
      {
        id: "textbooks",
        title: "Textbooks",
        about: "The shelf and what each book offers.",
        pages: ["/textbooks"],
        steps: [
          {
            at: "book-guide",
            title: "A guide made for Atlas",
            text: "Start here if you have no book of your own. You can read it on the screen.",
          },
          {
            at: "book-shelf",
            title: "Books by series",
            text: "Each book says its level and what Atlas has: pages to read, recordings, or only a place to note your work.",
          },
          {
            at: "page-title",
            title: "Your own copy",
            text: "You can use Atlas together with a paper book: keep a log of the pages you have done.",
          },
        ],
      },
      {
        id: "textbook",
        title: "A textbook",
        about: "Units, exercises and your study log.",
        pages: ["/textbooks/*"],
        find: {
          path: async (get) => {
            const books = await get<Book[]>("textbooks");
            const book = books.find((b) => b.resources.some((r) => r.pages.length)) ?? books[0];
            return book && `/textbooks/${book.id}`;
          },
          none: "There is no textbook to show yet.",
        },
        steps: [
          {
            at: "page-actions",
            title: "Read or plan",
            text: "Open the pages, or let your study plan work with this book.",
          },
          {
            at: "book-facts",
            title: "About the book",
            text: "The edition, its level, and what you can open here.",
          },
          {
            at: "book-units",
            title: "Units and exercises",
            text: "Some exercises can be done on the screen, with checked answers. The line shows your last score.",
          },
          {
            at: "study-log",
            title: "Study log",
            text: "Note the unit and page you reached and when you want to review it. Overview reminds you on that day.",
          },
        ],
      },
      {
        id: "reader",
        title: "The book reader",
        about: "Turn pages, search, and find the recording.",
        pages: ["/textbooks/*/reader"],
        find: {
          path: async (get) => {
            const book = (await get<Book[]>("textbooks")).find((b) => b.resources.some((r) => r.pages.length));
            return book && `/textbooks/${book.id}/reader`;
          },
          none: "There is no book to read on the screen yet.",
        },
        steps: [
          {
            at: "reader-find",
            title: "Find a place",
            text: "Go to a unit, or search for words in the book.",
          },
          {
            at: "reader-tools",
            title: "Pages and size",
            text: "Turn the page, make it larger, or read it as plain text. Bookmark keeps a page for later. The arrow keys turn pages too.",
          },
          {
            at: "reader-page",
            title: "The page",
            text: "Atlas remembers the last page you opened, and Overview takes you back to it.",
          },
          {
            at: "reader-exercises",
            title: "Exercises of this page",
            text: "When the page has an exercise for the screen, its button is here.",
          },
          {
            at: "reader-audio",
            title: "Recordings",
            text: "The recording for this page comes first. You can also choose another one.",
          },
        ],
      },
      {
        id: "textbook-exercise",
        title: "A textbook exercise",
        about: "Answer on the screen and see your attempts.",
        pages: ["/textbooks/*/exercises/*"],
        find: {
          path: async (get) => {
            for (const b of (await get<Book[]>("textbooks")).filter((x) => x.resources.some((r) => r.pages.length))) {
              const [exercise] = (await get<{ exercises: Row[] }>(`textbooks/${b.id}/intelligence`)).exercises;
              if (exercise) return `/textbooks/${b.id}/exercises/${exercise.id}`;
            }
            return null;
          },
          none: "There is no textbook exercise for the screen yet.",
        },
        steps: [
          {
            at: "exercise-goal",
            title: "What you practise",
            text: "The aim, the instructions and, when there is one, the word limit.",
          },
          {
            at: "exercise-pages",
            title: "Pages from the book",
            text: "Open the page the exercise belongs to and close it again.",
          },
          {
            at: "exercise-form",
            title: "Your answers",
            text: "Save a draft and go on later, or submit to see which answers are correct.",
          },
          {
            at: "exercise-attempts",
            title: "Attempt history",
            text: "Each time you submit is kept, so you can see that you get better.",
          },
        ],
      },
      {
        id: "courses",
        title: "Courses",
        about: "Choose a course for your level.",
        pages: ["/courses"],
        steps: [
          {
            at: "course-row",
            title: "One course",
            text: "Its level, the band it is for, the skills in it and how far you are.",
            or: [{ at: "empty", title: "No courses yet", text: "Courses appear here when they are ready." }],
          },
          {
            at: "page-actions",
            title: "Go back to your work",
            text: "Review mistakes gives you the exercises you missed. History & notes keeps your answers and your own notes.",
          },
          {
            at: "page-title",
            title: "At your own speed",
            text: "There are no dates. Pause a course and take it up again when you want.",
          },
        ],
      },
      {
        id: "course",
        title: "A course",
        about: "Its units, and how to start or pause it.",
        pages: ["/courses/*"],
        find: {
          path: async (get) => {
            const [course] = (await get<Learn>("learn")).courses;
            return course && `/courses/${course.id}`;
          },
          none: "There is no course to show yet.",
        },
        steps: [
          {
            at: "page-actions",
            title: "Start, continue or pause",
            text: "The button takes you to the lesson you reached last.",
          },
          {
            at: "course-outline",
            title: "Units and lessons",
            text: "Lessons you have finished are marked. You can open any lesson, not only the next one.",
          },
          {
            at: "course-about",
            title: "What you will learn",
            text: "The aims of the course, how long it takes and what you should know before.",
          },
        ],
      },
      {
        id: "lesson",
        title: "A lesson",
        about: "Exercises, your notes and the next activity.",
        pages: ["/workbook/*"],
        find: {
          path: async (get) => {
            const open = (await get<Learn>("learn")).sessions.find((s) => s.active);
            return open && `/workbook/${open.id}`;
          },
          none: "Start a course first. Then this tour shows you around your lesson.",
        },
        steps: [
          {
            at: "lesson-list",
            title: "All activities",
            text: "Go to any activity. A tick means done, an arrow in a circle means look at it again.",
          },
          {
            at: "lesson-exercise",
            title: "The exercise",
            text: "Answer and check it. You see at once whether it is right, and why.",
          },
          {
            at: "lesson-next",
            title: "Go on",
            text: "To the next activity or back to the one before.",
          },
          {
            at: "lesson-notes",
            title: "Private notes",
            text: "Write what you want to remember about the activity, the lesson or the course. Only you can read it.",
          },
        ],
      },
      {
        id: "workbook-history",
        title: "Workbook history",
        about: "Your answers and your notes from all courses.",
        pages: ["/workbook/history"],
        steps: [
          {
            at: "attempts",
            title: "Your attempts",
            text: "Open one to read your answer and the feedback, or go back to its lesson.",
          },
          {
            at: "course-notes",
            title: "Private notes",
            text: "All your notes in one place. Search them before an exam.",
          },
          {
            at: "page-actions",
            title: "Review mistakes",
            text: "Shows only what you missed.",
          },
        ],
      },
      {
        id: "workbook-review",
        title: "Review mistakes",
        about: "Try again what you missed.",
        pages: ["/workbook/review"],
        steps: [
          {
            at: "attempts",
            title: "To review",
            text: "The exercises you got wrong. Retry opens one again.",
          },
          {
            at: "page-title",
            title: "How the list gets shorter",
            text: "A correct answer takes the exercise off this list.",
          },
          {
            at: "page-actions",
            title: "History and notes",
            text: "All your attempts are still there, also the correct ones.",
          },
        ],
      },
    ],
  },
  {
    id: "library",
    title: "Library and saved",
    about: "Official material, real sample answers and what you kept.",
    tours: [
      {
        id: "library",
        title: "Library",
        about: "Four kinds of material for reading.",
        pages: ["/library"],
        steps: [
          {
            at: "library-tabs",
            title: "Four shelves",
            text: "Assessment has the official criteria. Sample scripts are real answers with an examiner's band. Phrases are ideas in English and Vietnamese. Guides are study notes.",
          },
          {
            at: "row",
            title: "One document",
            text: "Select it to read it here. You do not have to download anything.",
            or: [{ at: "empty", title: "Nothing here yet", text: "Documents appear here when they are ready." }],
          },
          saveStep,
        ],
      },
      {
        id: "library-document",
        title: "Band descriptors",
        about: "Read an official document.",
        pages: ["/library/resources/*", "/library/documents/*"],
        find: first("assessment/resources?limit=1", "/library/resources", "There is no document to show yet."),
        steps: [
          {
            at: "library-view",
            title: "Pages or text",
            text: "See the original pages, or the plain text, which is easier to read on a phone.",
          },
          {
            at: "library-pages",
            title: "The document",
            text: "Read one column at a time: what does the band you want ask for?",
          },
          saveStep,
        ],
      },
      {
        id: "sample-script",
        title: "A sample script",
        about: "A real answer with the examiner's band.",
        pages: ["/library/scripts/*"],
        find: first("assessment/exemplars?limit=1", "/library/scripts", "There is no sample script to show yet."),
        steps: [
          {
            at: "page-title",
            title: "The band",
            text: "This band is from an examiner, not from AI. From here you can also open the question.",
          },
          {
            at: "script-answer",
            title: "The answer",
            text: "Read it and guess the band before you look at the comments.",
          },
          {
            at: "script-comments",
            title: "What the examiner says",
            text: "Why the answer got this band. Look for the same points in your own writing.",
          },
          {
            at: "script-pages",
            title: "Original pages",
            text: "The page as it was published.",
          },
        ],
      },
      {
        id: "saved",
        title: "Saved",
        about: "Questions, documents and words you kept.",
        pages: ["/saved"],
        steps: [
          {
            at: "row",
            title: "Something you saved",
            text: "Select it to open it. Press the bookmark again to take it off the list.",
            or: [
              {
                at: "empty",
                title: "Nothing saved yet",
                text: "Press Save on a question, a document or a word, and it appears here.",
              },
            ],
          },
          {
            at: "page-actions",
            title: "Show one kind",
            text: "Only questions, only words, and so on.",
          },
          {
            at: "page-title",
            title: "On every device",
            text: "What you save belongs to your account, so you find it on your phone too.",
          },
        ],
      },
    ],
  },
  {
    id: "plan",
    title: "Study plan",
    about: "What to study each day, and why.",
    tours: [
      {
        id: "study-plan",
        title: "Today",
        about: "Your week, day by day.",
        pages: ["/learning"],
        steps: [
          planTabs,
          {
            at: "plan-day",
            title: "Today",
            text: "What the plan suggests for today and how long it takes. Start opens the work directly.",
            or: [
              {
                at: "empty",
                title: "You have no plan yet",
                text: "Set one up with a few questions, or let Atlas build one from what you have done. Everything stays open without a plan.",
              },
            ],
          },
          {
            at: "activity",
            title: "One activity",
            text: "It says why it is in your plan. You can move it to another day or skip it. Nothing counts against you.",
            or: [
              {
                at: "plan-uses",
                title: "What a plan uses",
                text: "Your target and time, your scores, AI feedback you asked for, and your words. You see the reason for each suggestion.",
              },
            ],
          },
          {
            at: "plan-week",
            title: "The rest of the week",
            text: "The next days. The plan changes when your results change.",
          },
          {
            at: "plan-focus",
            title: "What the plan leans on",
            text: "The skills and question types it works on most, with the results behind them.",
          },
          {
            at: "plan-add",
            title: "Add something",
            text: "Put your own activity on a day. The plan works around it.",
          },
        ],
      },
      {
        id: "plan-setup",
        title: "Set up a plan",
        about: "Five short steps. You can skip all of them.",
        pages: ["/learning/setup"],
        steps: [
          {
            at: "setup-steps",
            title: "Five steps",
            text: "Your goal, your level, your week, how you like to study, and a starting point.",
          },
          {
            at: "setup-question",
            title: "The questions",
            text: "Answer what you know. An answer you leave out is fine, and you can change all of them later.",
          },
          {
            at: "setup-buttons",
            title: "Save, skip or stop",
            text: "Save and continue keeps your answers. Skip this step leaves it out. Not now closes the setup.",
          },
        ],
      },
      {
        id: "roadmap",
        title: "Roadmap",
        about: "The stages up to your exam, and your evidence.",
        pages: ["/learning/roadmap"],
        steps: [
          {
            at: "stages",
            title: "Stages",
            text: "The way from now to your exam. Each stage says when it is reached.",
            or: [
              {
                at: "empty",
                title: "Stages come with a plan",
                text: "When you have a study plan, its stages up to the exam appear here.",
              },
            ],
          },
          {
            at: "programme",
            title: "Starting resource",
            text: "The book or course that fits you best, and why. You can choose another one.",
          },
          {
            at: "evidence",
            title: "Your evidence",
            text: "What Atlas knows about each area, from your own practice. One mistake is never called a weakness.",
          },
        ],
      },
      {
        id: "weekly-review",
        title: "Weekly review",
        about: "What you did this week.",
        pages: ["/learning/review"],
        steps: [
          {
            at: "week-switch",
            title: "Choose a week",
            text: "Go back to earlier weeks and compare.",
          },
          {
            at: "week-summary",
            title: "In a few sentences",
            text: "What you did, taken from your records. Days without study do not count against you.",
          },
          {
            at: "week-figures",
            title: "The figures",
            text: "Days with study, planned activities, words and exercises.",
            or: [
              {
                at: "empty",
                title: "Nothing in this week yet",
                text: "Practise something, and your days, words and exercises are counted here.",
              },
            ],
          },
          {
            at: "week-patterns",
            title: "What stood out",
            text: "What went well and what to look at again.",
          },
        ],
      },
      {
        id: "readiness",
        title: "Readiness",
        about: "How much you have practised of each skill.",
        pages: ["/learning/readiness"],
        steps: [
          {
            at: "ready-figures",
            title: "Where you are",
            text: "Days to the exam, days you studied, and words in your deck.",
          },
          {
            at: "ready-skills",
            title: "By skill",
            text: "What you have practised, what is missing, and how much Atlas can say about it.",
          },
          {
            at: "ready-notes",
            title: "Read this too",
            text: "This page does not tell you your result. It shows where you have not practised enough to know.",
          },
        ],
      },
      {
        id: "placement-checks",
        title: "Placement checks",
        about: "A short check to find where to begin.",
        pages: ["/learning/diagnostic"],
        steps: [
          {
            at: "check-card",
            title: "One check",
            text: "One skill at a time. The card says what it is for and how long it takes. Nothing starts until you press Start check.",
          },
          {
            at: "check-results",
            title: "Your checks",
            text: "What each check found, and what to practise first. There is no band.",
          },
          planTabs,
          {
            at: "page-title",
            title: "Only if you want",
            text: "You never have to take a check. Your normal practice tells the plan enough after some time.",
          },
        ],
      },
      {
        id: "plan-settings",
        title: "Plan settings",
        about: "Change your goal, your days and your time.",
        pages: ["/learning/settings"],
        steps: [
          {
            at: "plan-goal",
            title: "Your goal",
            text: "Module, target and exam date. They are the same as in Settings.",
          },
          {
            at: "plan-hours",
            title: "Your week",
            text: "The days you can study and for how long. The plan never gives you more.",
          },
          {
            at: "plan-save",
            title: "Save",
            text: "The days ahead are planned again. What changed is listed on the plan page.",
          },
        ],
      },
    ],
  },
  {
    id: "feedback",
    title: "AI feedback and tutor",
    about: "What AI can tell you, and how far to trust it.",
    tours: [
      {
        id: "assessments",
        title: "Assessments",
        about: "All your AI feedback in one list.",
        pages: ["/assessments"],
        steps: [
          {
            at: "row",
            title: "One assessment",
            text: "The question, the day, and an estimated band when it is ready. Select it to read the report. An answer of a mock exam can be marked Waiting to be sent: Atlas sends it by itself.",
            or: [
              {
                at: "empty",
                title: "No feedback yet",
                text: "Finish a Writing or Speaking task and choose Get AI feedback on its result page. The report then appears here.",
              },
            ],
          },
          {
            at: "nav-bell",
            title: "You do not have to wait",
            text: "Feedback takes some minutes. The bell shows a number when it is ready.",
          },
          {
            at: "page-title",
            title: "An estimate",
            text: "The bands here are for practice. They are not official IELTS scores.",
          },
        ],
      },
      {
        id: "report",
        title: "A feedback report",
        about: "Read the estimate, the reasons and the corrections.",
        pages: [example("report"), "/assessments/*"],
        example: true,
        steps: [
          {
            at: "report-tabs",
            title: "One view for each reviewer",
            text: "Two AI reviewers can read your answer. The first tab brings them together, the others show each one alone.",
          },
          {
            at: "report-band",
            title: "The estimated band",
            text: "Always marked AI ESTIMATE. It is for this one task, not for your whole Writing test.",
          },
          {
            at: "report-priorities",
            title: "Improve these first",
            text: "If you read only one part, read this one.",
          },
          {
            at: "report-criteria",
            title: "By criterion",
            text: "The four things an examiner marks, each with its estimate and the reason.",
          },
          {
            at: "report-text",
            title: "Your text with notes",
            text: "The numbers in your text belong to the notes. Each note has a suggestion and says why.",
          },
        ],
      },
      {
        id: "methodology",
        title: "How AI estimates work",
        about: "How an estimate is made, and its limits.",
        pages: ["/assessments/methodology"],
        steps: [
          {
            at: "method-what",
            title: "What you get",
            text: "How the reviewers work and why their quotations are checked against your text.",
          },
          {
            at: "method-writing",
            title: "How close it was",
            text: "A small test with real examiner bands. Strong answers were often estimated too low.",
          },
          {
            at: "method-limits",
            title: "The limits",
            text: "Read this before you worry about a band. AI can miss mistakes and can be wrong.",
          },
        ],
      },
      {
        id: "tutor",
        title: "Tutor",
        about: "Ask about your practice, grammar or the criteria.",
        pages: ["/tutor"],
        needs: "tutor",
        steps: [
          {
            at: "tutor-ideas",
            title: "Ideas for a question",
            text: "Select one to ask it, or write your own below.",
          },
          {
            at: "tutor-form",
            title: "Your question",
            text: "The line below says which AI answers, how long it takes and how many questions you have left today.",
          },
          {
            at: "tutor-list",
            title: "Earlier conversations",
            text: "Kept for you only. Open one to go on with it.",
          },
          {
            at: "page-title",
            title: "Ask from other pages",
            text: "Results, reports and words have their own Ask button. The tutor then knows what you are looking at. It is closed while a mock exam is open.",
          },
        ],
      },
    ],
  },
  {
    id: "record",
    title: "Your record and settings",
    about: "What you have done, and how Atlas works for you.",
    tours: [
      {
        id: "history",
        title: "History",
        about: "Every practice session.",
        pages: ["/history"],
        steps: [
          {
            at: "row",
            title: "One session",
            text: "Open it to go on, or to see your answers and the correct ones.",
            or: [
              {
                at: "empty",
                title: "No practice yet",
                text: "Each time you start practice, it is listed here, newest first.",
              },
            ],
          },
          {
            at: "page-actions",
            title: "One skill only",
            text: "Show only Writing, Speaking, Reading or Listening.",
          },
          {
            at: "page-title",
            title: "Nothing gets lost",
            text: "You can leave practice at any time. Your answers are kept, and you find them here.",
          },
        ],
      },
      {
        id: "progress",
        title: "Progress",
        about: "Your totals and charts.",
        pages: ["/progress"],
        steps: [
          {
            at: "progress-skills",
            title: "By skill",
            text: "Sessions, time and correct answers. Writing and Speaking have no score here.",
            or: [
              {
                at: "empty",
                title: "Nothing to show yet",
                text: "After your first practice or word review, your totals and charts appear here.",
              },
            ],
          },
          {
            at: "progress-time",
            title: "Time per week",
            text: "Short practice every week helps more than one long day.",
          },
          {
            at: "progress-words",
            title: "Vocabulary",
            text: "Words in your deck and your reviews in the last 30 days.",
          },
          {
            at: "page-actions",
            title: "More detail",
            text: "The weekly review tells you about one week, the workbook history about your lessons.",
          },
        ],
      },
      {
        id: "notifications",
        title: "Notifications",
        about: "Messages about your AI feedback.",
        pages: ["/notifications"],
        steps: [
          {
            at: "notices",
            title: "Your messages",
            text: "Select one to open the report it is about.",
            or: [
              {
                at: "empty",
                title: "No messages yet",
                text: "Atlas writes to you here when your AI feedback is ready.",
              },
            ],
          },
          {
            at: "nav-bell",
            title: "The bell",
            text: "The number shows new messages. When you open this page they count as read.",
          },
          {
            at: "page-title",
            title: "On every device",
            text: "The messages belong to your account, so you see them on your phone too.",
          },
        ],
      },
      {
        id: "settings",
        title: "Settings",
        about: "Your exam date, the display, words and AI.",
        pages: ["/settings"],
        steps: [
          {
            at: "set-study",
            title: "Your study",
            text: "Module, target band, exam date and the skills you want first. Press Save when you have changed something.",
          },
          {
            at: "set-display",
            title: "Display",
            text: "Light or dark, and the size of long texts. This is for the device you are using now.",
          },
          {
            at: "set-words",
            title: "Word look-up",
            text: "Select a word on a page to see its meaning. Here you can hide the Vietnamese.",
          },
          {
            at: "set-ai",
            title: "AI feedback",
            text: "You decide whether your answers may be sent to Google Gemini. Without your yes, only the AI on this server reads them.",
          },
        ],
      },
    ],
  },
];

export const TOURS: Tour[] = SECTIONS.flatMap((s) => s.tours);
export const tourById = (id: string | null | undefined) => TOURS.find((t) => t.id === id);

const matches = (pattern: string, path: string) => {
  const a = pattern.split("/");
  const b = path.split("/");
  return a.length === b.length && a.every((part, i) => part === "*" || part === b[i]);
};
export const onPage = (tour: Tour, path: string) => tour.pages.some((p) => matches(p, path));

/** The tour of a screen. A page with its own address wins over `*`: "/speaking/examiner" is not a topic. */
export const tourForPath = (path: string) =>
  TOURS.find((t) => t.id !== FIRST && t.pages.includes(path)) ?? TOURS.find((t) => onPage(t, path));

/** Without the tours of parts that are switched off. */
export const offered = (features: Partial<Record<Feature, boolean>>) =>
  SECTIONS.map((s) => ({ ...s, tours: s.tours.filter((t) => !t.needs || features[t.needs]) }));
