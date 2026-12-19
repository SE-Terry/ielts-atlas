import type { Metadata } from "next";
import { Course } from "@/components/learn/courses";

export const metadata: Metadata = { title: "Course" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Course id={id} key={id} />;
}
