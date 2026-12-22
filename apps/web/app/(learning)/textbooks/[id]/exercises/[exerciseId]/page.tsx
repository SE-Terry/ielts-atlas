import { TextbookExerciseWorkspace } from "@/components/textbook-exercise";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; exerciseId: string }>;
}) {
  const { id, exerciseId } = await params;
  return <TextbookExerciseWorkspace bookId={id} exerciseId={exerciseId} />;
}
