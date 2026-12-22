import type { Metadata } from "next";
import { ExamView } from "./view";

export const metadata: Metadata = { title: "Exam" };

export default async function ExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  return <ExamView id={examId} />;
}
