import type { Metadata } from "next";
import { Workbook } from "@/components/learn/workbook";

export const metadata: Metadata = { title: "Workbook" };

export default async function Page({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <Workbook id={sessionId} key={sessionId} />;
}
