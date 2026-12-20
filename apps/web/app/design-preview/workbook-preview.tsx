"use client";
import { WorkbookExercise } from "@/components/resources/workbook";
import type { WorkbookItem } from "@/components/resources/types";

export function WorkbookPreview({ items }: { items: WorkbookItem[] }) {
  return <WorkbookExercise title="Fixture exercise" instructions="Fixture instructions. Complete the items, then check." items={items} />;
}
