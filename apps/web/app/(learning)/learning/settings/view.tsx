"use client";
import { LearningNav } from "@/components/learning/parts";
import { ProfileForm } from "@/components/learning/profile-form";
import { Failure, PageHeader, RowsSkeleton } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useLearningProfile } from "@/lib/learning";

export function PlanSettings() {
  const profile = useLearningProfile();
  return (
    <>
      <PageHeader
        title="Plan settings"
        lede="What the study plan knows about you. Target, module and exam date are shared with Settings. Every answer is optional."
      />
      <LearningNav />
      {profile.isPending ? (
        <RowsSkeleton label="Loading your settings" />
      ) : profile.error ? (
        <Failure message={messageOf(profile.error)} retry={() => profile.refetch()} />
      ) : (
        <ProfileForm profile={profile.data} mode="settings" />
      )}
    </>
  );
}
