"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { AssessmentReport } from "@/components/ai/report";
import { Lobby } from "@/components/exams/lobby";
import { Results } from "@/components/exams/results";
import { ObjectiveWorkspace } from "@/components/practice/objective";
import { SessionReview } from "@/components/practice/review";
import { SpeakingWorkspace } from "@/components/practice/speaking";
import { WritingWorkspace } from "@/components/practice/writing";
import { InterviewRoom } from "@/components/speaking/room";
import { PageHeader, Tag } from "@/components/ui";
import * as content from "./content";

const SCREENS: Record<string, () => ReactNode> = {
  "reading-test": () => <ObjectiveWorkspace session={content.readingPractice()} />,
  "listening-test": () => <ObjectiveWorkspace session={content.listeningPractice()} />,
  "writing-test": () => <WritingWorkspace session={content.writingPractice()} />,
  "speaking-test": () => <SpeakingWorkspace session={content.speakingPractice()} />,
  interview: () => <InterviewRoom id={content.EXAMPLE} />,
  results: () => <SessionReview session={content.finishedReading()} />,
  "exam-lobby": () => <Lobby exam={content.examBefore()} />,
  "exam-results": () => <Results {...content.examAfter()} />,
  report: () => (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="Academic Writing Task 2 assessment" lede={<Tag tone="ready">Ready</Tag>} />
      <AssessmentReport assessment={content.assessment()} />
    </main>
  ),
};

/**
 * One of the app's own screens with invented content. It has its own data and is `inert`, so nothing in it can be
 * pressed, nothing is asked of the server and nothing is saved.
 */
export function ExampleScreen({ screen }: { screen: string }) {
  const [client] = useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, gcTime: Number.POSITIVE_INFINITY, retry: false, refetchOnWindowFocus: false } } });
    for (const [key, data] of content.answers()) c.setQueryData(key, data);
    return c;
  });
  const [body] = useState(() => SCREENS[screen]?.());
  return (
    <QueryClientProvider client={client}>
      <div inert className="example-screen">
        {body}
      </div>
    </QueryClientProvider>
  );
}
