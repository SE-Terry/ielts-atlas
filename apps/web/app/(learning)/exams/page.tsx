import type { Metadata } from "next";
import { Exams } from "./view";

export const metadata: Metadata = { title: "Exams" };

type Query = Record<string, string | string[] | undefined>;
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? q[k] : undefined);
  return <Exams kind={one("kind")} skill={one("skill")} type={one("type")} />;
}
