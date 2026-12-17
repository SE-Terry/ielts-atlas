import type { Metadata } from "next";
import { AssessmentView } from "./view";

export const metadata: Metadata = { title: "Assessment" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AssessmentView id={id} />;
}
