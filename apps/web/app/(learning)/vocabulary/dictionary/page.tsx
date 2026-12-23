import type { Metadata } from "next";
import { Dictionary } from "./dictionary";

export const metadata: Metadata = { title: "Dictionary" };

export default function Page() {
  return <Dictionary />;
}
