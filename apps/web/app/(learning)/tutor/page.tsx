import type { Metadata } from "next";
import { Tutor } from "./tutor";

export const metadata: Metadata = { title: "Tutor" };

export default function Page() {
  return <Tutor />;
}
