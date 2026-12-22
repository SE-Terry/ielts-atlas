import type { Metadata } from "next";
import { InterviewRoom } from "@/components/speaking/room";

export const metadata: Metadata = { title: "Speaking interview" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <InterviewRoom id={(await params).id} />;
}
