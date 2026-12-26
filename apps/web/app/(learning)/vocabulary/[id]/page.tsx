import type { Metadata } from "next";
import { Entry } from "./entry";
import { OwnEntry } from "./own";

export const metadata: Metadata = { title: "Word" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return id.startsWith("own-") ? <OwnEntry id={id} /> : <Entry id={id} />;
}
