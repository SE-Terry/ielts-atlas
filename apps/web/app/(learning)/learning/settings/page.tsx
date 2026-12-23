import type { Metadata } from "next";
import { PlanSettings as View } from "./view";

export const metadata: Metadata = { title: "Plan settings" };

export default function Page() {
  return <View />;
}
