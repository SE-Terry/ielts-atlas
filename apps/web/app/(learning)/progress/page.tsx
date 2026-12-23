import type { Metadata } from "next";
import { Progress as View } from "./view";

export const metadata: Metadata = { title: "Progress" };

export default function Page() {
  return <View />;
}
