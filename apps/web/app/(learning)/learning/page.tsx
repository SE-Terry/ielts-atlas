import type { Metadata } from "next";
import { Today as View } from "./view";

export const metadata: Metadata = { title: "Study plan" };

export default function Page() {
  return <View />;
}
