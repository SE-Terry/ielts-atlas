import type { Metadata } from "next";
import { ReadingList } from "./list";

export const metadata: Metadata = { title: "Reading" };

export default function Page() {
  return <ReadingList />;
}
