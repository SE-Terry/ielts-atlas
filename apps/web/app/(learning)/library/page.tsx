import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Library } from "./library";

export const metadata: Metadata = { title: "Library" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton label="Loading the library" />}>
      <Library />
    </Suspense>
  );
}
