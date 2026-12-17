import type { Metadata } from "next";
import { SessionView } from "./session";

export const metadata: Metadata = { title: "Practice" };

export default async function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <SessionView id={sessionId} />;
}
