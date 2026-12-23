import type { Metadata } from "next";
import { SpeakingBank } from "./bank";

export const metadata: Metadata = { title: "Speaking" };

export default function SpeakingPage() {
  return <SpeakingBank />;
}
