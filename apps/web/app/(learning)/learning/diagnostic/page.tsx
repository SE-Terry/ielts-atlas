import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Diagnostic as View } from "./view";

export const metadata: Metadata = { title: "Placement checks" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton />}>
      <View />
    </Suspense>
  );
}
