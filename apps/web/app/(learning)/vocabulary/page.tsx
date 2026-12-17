import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Explorer } from "./explorer";

export const metadata: Metadata = { title: "Vocabulary" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton label="Loading vocabulary" />}>
      <Explorer />
    </Suspense>
  );
}
