import type { Metadata } from "next";
import { Deck } from "./deck";

export const metadata: Metadata = { title: "Your deck" };

export default function Page() {
  return <Deck />;
}
