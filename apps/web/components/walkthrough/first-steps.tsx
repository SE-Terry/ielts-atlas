"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { markKey, readMarks } from "@/lib/walkthrough/marks";

const NewLearner = dynamic(() => import("./new-learner").then((m) => m.NewLearner), { ssr: false });

/** Opens "First steps" on Overview for a learner who has not done anything yet, one time. */
export function FirstSteps({ email }: { email: string }) {
  const path = usePathname();
  const key = markKey(email);
  const [ask, setAsk] = useState(false);
  useEffect(() => setAsk(path === "/" && !readMarks(key)["first-steps"]), [path, key]);
  return ask ? <NewLearner account={key} /> : null;
}
