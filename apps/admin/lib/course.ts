/** The smallest body the course validator accepts; the editor fills in the rest. */
export function starter(id: string, title: string) {
  return {
    id,
    title,
    series: "IELTS Atlas",
    description: "Describe what the learner will practise.",
    version: 1,
    level: "Foundation",
    band: "4.0–5.0",
    skills: ["reading"],
    objectives: ["State one objective"],
    minutes: 20,
    prerequisites: [],
    source: "Atlas original",
    units: [
      {
        id: `${id}-unit-1`,
        title: "Unit 1",
        lessons: [
          {
            id: `${id}-lesson-1`,
            title: "Lesson 1",
            activities: [
              { id: `${id}-activity-1`, title: "Reflect", skill: "reading", kind: "reflection", prompt: "Write the prompt.", learn: "What the learner should notice.", example: "An example answer.", hint: "A hint.", explanation: "Why this matters." },
            ],
          },
        ],
      },
    ],
  };
}
