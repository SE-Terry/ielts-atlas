import type { Metadata } from "next";
import { SpeakingPrompt } from "./prompt";

export const metadata: Metadata = { title: "Speaking prompt" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SpeakingPrompt id={id} />;
}
