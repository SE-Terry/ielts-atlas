import type { Metadata } from "next";
import { AssessmentList } from "./list";

export const metadata: Metadata = { title: "Assessments" };

export default function Page() {
  return <AssessmentList />;
}
