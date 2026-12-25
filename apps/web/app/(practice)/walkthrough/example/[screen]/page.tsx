import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOURS } from "@/lib/walkthrough/tours";
import { Example } from "./example";

export const metadata: Metadata = { title: "Example" };

export default async function Page({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params;
  if (!TOURS.some((t) => t.pages.includes(`/walkthrough/example/${screen}`))) notFound();
  return <Example screen={screen} />;
}
