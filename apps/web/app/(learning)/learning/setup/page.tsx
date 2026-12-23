import type { Metadata } from "next";
import { Setup as View } from "./view";

export const metadata: Metadata = { title: "Set up your study plan" };

export default function Page() {
  return <View />;
}
