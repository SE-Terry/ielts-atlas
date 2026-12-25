"use client";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { LinkButton, Tag } from "@/components/ui";
import { useWalkthrough } from "@/components/walkthrough/provider";
import { useMe } from "@/lib/queries";
import { markKey } from "@/lib/walkthrough/marks";
import { tourForPath } from "@/lib/walkthrough/tours";

const ExampleScreen = dynamic(() => import("@/components/walkthrough/examples/screens").then((m) => m.ExampleScreen), { ssr: false });

export function Example({ screen }: { screen: string }) {
  const { running, start } = useWalkthrough();
  const email = useMe().data?.email;
  const path = `/walkthrough/example/${screen}`;
  // An example is only there for its tour: opened by its address, or loaded again, it starts the tour.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the account is known
  useEffect(() => {
    const tour = tourForPath(path);
    if (email && tour && !running) start({ tour, path, from: "hub", key: markKey(email) });
  }, [email]);
  return (
    <div className="example">
      <div className="sticky top-0 z-40 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule bg-surface-raised px-3 py-1.5 text-sm sm:px-5">
        <Tag tone="accent">Example</Tag>
        <p className="min-w-0 flex-1 text-ink max-sm:text-xs">Invented text, not your work. Nothing is saved.</p>
        <LinkButton size="sm" variant="quiet" href="/walkthrough">
          Leave
        </LinkButton>
      </div>
      <ExampleScreen screen={screen} />
    </div>
  );
}
