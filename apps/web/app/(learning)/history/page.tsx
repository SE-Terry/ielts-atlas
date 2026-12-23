import type { Metadata } from "next";
import { History as View } from "./view";

export const metadata: Metadata = { title: "History" };

export default function Page() {
  return <View />;
}
