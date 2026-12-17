import type { Metadata } from "next";
import { WritingQuestion } from "./question";

export const metadata: Metadata = { title: "Writing question" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WritingQuestion id={id} />;
}
