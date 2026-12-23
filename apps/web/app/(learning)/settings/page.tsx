import type { Metadata } from "next";
import { Settings as View } from "./view";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <View />;
}
