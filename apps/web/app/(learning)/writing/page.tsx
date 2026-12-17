import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { WritingBank } from "./bank";

export const metadata: Metadata = { title: "Writing" };

export default function WritingPage() {
  return (
    <Suspense fallback={<RowsSkeleton label="Loading writing questions" />}>
      <WritingBank />
    </Suspense>
  );
}
