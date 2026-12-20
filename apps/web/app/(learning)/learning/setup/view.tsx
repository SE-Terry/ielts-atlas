"use client";
import { ProfileForm } from "@/components/learning/profile-form";
import { Failure, PageHeader, RowsSkeleton } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useLearningProfile } from "@/lib/learning";

export function Setup() {
  const profile = useLearningProfile();
  return (
    <>
      <PageHeader
        title="Set up your study plan"
        lede="Five short steps, all optional. Your answers shape the plan; you can change them any time in Plan settings."
        back={{ href: "/learning", label: "Study plan" }}
      />
      {profile.isPending ? (
        <RowsSkeleton label="Loading your answers" />
      ) : profile.error ? (
        <Failure message={messageOf(profile.error)} retry={() => profile.refetch()} />
      ) : (
        <ProfileForm profile={profile.data} mode="setup" />
      )}
    </>
  );
}
