import type { Metadata } from "next";
import { Review as View } from "./view";

export const metadata: Metadata = { title: "Weekly review" };

export default function Page() {
  return <View />;
}
