import type { Metadata } from "next";
import { Detail } from "./detail";

export const metadata: Metadata = { title: "Library" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Detail id={id} />;
}
