"use client";
import { useEffect, useRef } from "react";
import { usePlan } from "@/lib/learning";
import { useHistory, useVocabularyProgress } from "@/lib/queries";
import { addMark, isNew } from "@/lib/walkthrough/marks";
import { FIRST, tourById } from "@/lib/walkthrough/tours";
import { useWalkthrough } from "./provider";

/** Asks what Overview asks too, so it costs no extra requests. */
export function NewLearner({ account }: { account: string }) {
  const { running, start } = useWalkthrough();
  const history = useHistory(undefined, 0, 50);
  const words = useVocabularyProgress();
  const plan = usePlan();
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current || running || !history.data || !words.data || !plan.data) return;
    // Not over a menu or a message the learner opened in the meantime.
    if (document.querySelector("dialog[open]")) return;
    decided.current = true;
    const tour = tourById(FIRST);
    if (tour && isNew({ sessions: history.data.length, cards: words.data.cards, plan: plan.data.exists })) start({ tour, path: "/", from: "first", key: account });
    else addMark(account, FIRST);
  }, [running, history.data, words.data, plan.data, start, account]);
  return null;
}
