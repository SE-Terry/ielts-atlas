import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Tutor } from "./tutor";

export const metadata: Metadata = { title: "Tutor" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton label="Loading the tutor" />}>
      <Tutor />
    </Suspense>
  );
}
