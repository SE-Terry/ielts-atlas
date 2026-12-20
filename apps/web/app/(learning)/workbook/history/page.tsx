import type { Metadata } from "next";
import { WorkbookHistory } from "@/components/learn/history";

export const metadata: Metadata = { title: "Workbook history" };

export default function Page() {
  return <WorkbookHistory />;
}
