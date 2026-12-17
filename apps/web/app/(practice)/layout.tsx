import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { profile, type Profile } from "@atlas/contracts";
import { serverApi } from "@/lib/server";

// Practice screens are focused: no sidebar. They still require a live session.
export const dynamic = "force-dynamic";

export default async function PracticeLayout({ children }: { children: React.ReactNode }) {
  const me = await serverApi<Profile>("me", profile);
  if (me.status === 401) {
    const path = (await headers()).get("x-atlas-path") ?? "/";
    redirect(`/login?expired=1&next=${encodeURIComponent(path)}`);
  }
  return children;
}
