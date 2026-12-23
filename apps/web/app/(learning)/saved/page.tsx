import type { Metadata } from "next";
import { Saved as View } from "./view";

export const metadata: Metadata = { title: "Saved" };

export default function Page() {
  return <View />;
}
