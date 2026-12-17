import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { SpeakingBank } from "./bank";

export const metadata: Metadata = { title: "Speaking" };

export default function SpeakingPage() {
  return (
    <Suspense fallback={<RowsSkeleton label="Loading speaking prompts" />}>
      <SpeakingBank />
    </Suspense>
  );
}
