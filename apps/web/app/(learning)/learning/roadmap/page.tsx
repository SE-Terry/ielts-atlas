import type { Metadata } from "next";
import { Suspense } from "react";
import { RowsSkeleton } from "@/components/ui";
import { Roadmap as View } from "./view";

export const metadata: Metadata = { title: "Roadmap" };

export default function Page() {
  return (
    <Suspense fallback={<RowsSkeleton />}>
      <View />
    </Suspense>
  );
}
