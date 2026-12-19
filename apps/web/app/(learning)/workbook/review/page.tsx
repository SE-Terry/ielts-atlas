import type { Metadata } from "next";
import { WorkbookReview } from "@/components/learn/history";

export const metadata: Metadata = { title: "Workbook review" };

export default function Page() {
  return <WorkbookReview />;
}
