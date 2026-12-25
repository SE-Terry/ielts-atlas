import { profile, type Profile } from "@atlas/contracts";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Shell } from "@/components/shell";
import { FirstSteps } from "@/components/walkthrough/first-steps";
import { LookUp } from "@/components/words/look-up";
import { Failure } from "@/components/ui";
import { serverApi } from "@/lib/server";

// Every learning page needs the learner's own session, so nothing here is cached.
export const dynamic = "force-dynamic";

export default async function LearningLayout({ children }: { children: React.ReactNode }) {
  const me = await serverApi<Profile>("me", profile);
  if (me.status === 401) {
    const path = (await headers()).get("x-atlas-path") ?? "/";
    redirect(`/login?expired=1&next=${encodeURIComponent(path)}`);
  }
  if (!me.data) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <Failure
          offline
          title="The study server is not responding"
          message="IELTS Atlas could not reach its backend. If you run this server, start it with `pnpm start:api`, then reload this page."
        />
      </main>
    );
  }
  return (
    <Shell name={me.data.name}>
      <LookUp>{children}</LookUp>
      <FirstSteps email={me.data.email} />
    </Shell>
  );
}
