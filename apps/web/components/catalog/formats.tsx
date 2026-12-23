import type { Section } from "@atlas/contracts";
import { Select } from "@/components/ui";

export function normalizeKind(label: string) {
  const kind = label
    .replace(/^.*Sample Task\s*[–-]\s*/i, "")
    .replace(/[:\s]+$/, "")
    .replace(/\s+\d+$/, "")
    .replace(/ \(letters\)$/, "")
    .toLowerCase();
  const names: Record<string, string> = {
    tfng: "True / False / Not Given",
    "true, false,": "True / False / Not Given",
    ynng: "Yes / No / Not Given",
    headings: "Matching headings",
    diagram: "Diagram label",
    "flow-chart": "Flow-chart completion",
    summary: "Summary completion",
    table: "Table completion",
    sentence: "Sentence completion",
    "short-": "Short answer",
    "short-answer questions": "Short answer",
    "matching sentence": "Matching sentence endings",
    identifying: "Identifying information or views",
    note: "Note completion",
  };
  if (/^page \d+/i.test(kind)) return "Other";
  return names[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
}
export function formats(section: Section) {
  return [...new Set((section.kinds ?? []).map(normalizeKind))];
}
export function FormatFilter({
  sections,
  value,
  set,
}: {
  sections: Section[];
  value: string;
  set: (v: string) => void;
}) {
  return (
    <label htmlFor="exercise-format" className="block text-sm font-bold [&>select]:mt-1 [&>select]:font-normal">
      Question type
      <Select id="exercise-format" value={value} onChange={(e) => set(e.target.value)}>
        <option value="">All question types</option>
        {[...new Set(sections.flatMap(formats))].sort().map((t) => (
          <option key={t}>{t}</option>
        ))}
      </Select>
    </label>
  );
}
