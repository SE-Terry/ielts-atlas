import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Dictionary } from "./dictionary";

export const metadata: Metadata = { title: "Dictionary" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton label="Loading dictionary" />}>
      <Dictionary />
    </Suspense>
  );
}
