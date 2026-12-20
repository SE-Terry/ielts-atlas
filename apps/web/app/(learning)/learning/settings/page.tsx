import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { PlanSettings as View } from "./view";

export const metadata: Metadata = { title: "Plan settings" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton />}>
      <View />
    </Suspense>
  );
}
