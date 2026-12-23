import type { Metadata } from "next";
import { Roadmap as View } from "./view";

export const metadata: Metadata = { title: "Roadmap" };

export default function Page() {
  return <View />;
}
