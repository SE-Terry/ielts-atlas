import type { Metadata } from "next";
import { Readiness as View } from "./view";

export const metadata: Metadata = { title: "Readiness" };

export default function Page() {
  return <View />;
}
