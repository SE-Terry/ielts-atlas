import type { Metadata } from "next";
import { Entry } from "./entry";

export const metadata: Metadata = { title: "Word" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Entry id={id} />;
}
