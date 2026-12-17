import type { Metadata } from "next";
import { ReadingItem } from "./item";

export const metadata: Metadata = { title: "Reading" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReadingItem id={id} />;
}
