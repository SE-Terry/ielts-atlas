import type { Metadata } from "next";
import { ListeningList } from "./list";

export const metadata: Metadata = { title: "Listening" };

export default function Page() {
  return <ListeningList />;
}
