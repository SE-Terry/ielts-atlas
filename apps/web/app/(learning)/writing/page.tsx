import type { Metadata } from "next";
import { WritingBank } from "./bank";

export const metadata: Metadata = { title: "Writing" };

export default function WritingPage() {
  return <WritingBank />;
}
