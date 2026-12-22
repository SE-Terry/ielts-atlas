import type { Metadata } from "next";
import { ExaminerLobby } from "@/components/speaking/lobby";

export const metadata: Metadata = { title: "Speaking examiner" };

export default function Page() {
  return <ExaminerLobby />;
}
