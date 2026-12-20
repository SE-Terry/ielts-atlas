import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Review as View } from "./view";

export const metadata: Metadata = { title: "Weekly review" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton />}>
      <View />
    </Suspense>
  );
}
