import type { Metadata } from "next";
import { Walkthrough } from "./view";

export const metadata: Metadata = { title: "Walkthrough" };
export default function Page() {
  return <Walkthrough />;
}
