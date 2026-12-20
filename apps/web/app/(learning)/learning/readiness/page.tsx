import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Readiness as View } from "./view";

export const metadata: Metadata = { title: "Readiness" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton />}>
      <View />
    </Suspense>
  );
}
