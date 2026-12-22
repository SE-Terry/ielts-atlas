import type { VoiceState } from "@/lib/speech";
import { cx } from "@/components/ui";

/** A rosette of fine lines, as on banknotes and passports: r(a) = R + A·cos(k·a). */
function rosette(radius: number, amplitude: number, petals: number, turn: number) {
  const points = Array.from({ length: 181 }, (_, i) => {
    const a = (i / 180) * Math.PI * 2;
    const r = radius + amplitude * Math.cos(petals * a + turn);
    return `${(60 + r * Math.cos(a)).toFixed(1)} ${(60 + r * Math.sin(a)).toFixed(1)}`;
  });
  return `M${points.join("L")}Z`;
}
const RINGS = [
  { d: rosette(24, 5, 9, 0), o: 0.9 },
  { d: rosette(24, 5, 9, Math.PI), o: 0.9 },
  { d: rosette(37, 6, 12, 0), o: 0.65 },
  { d: rosette(37, 6, 12, Math.PI), o: 0.65 },
  { d: rosette(50, 6, 16, 0), o: 0.4 },
  { d: rosette(50, 6, 16, Math.PI), o: 0.4 },
];
/** The examiner's seal. Its rings open while a question is being read out; the words beside it say so too. */
export function ExaminerSeal({ state, className }: { state: VoiceState; className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className={cx("text-passport-speaking-label", state === "speaking" && "seal-speaking", className)}>
      {RINGS.map((r, i) => (
        <path key={r.d.slice(0, 24)} d={r.d} fill="none" stroke="currentColor" strokeWidth="0.9" opacity={r.o} className="seal-ring" style={{ "--i": Math.floor(i / 2) } as React.CSSProperties} />
      ))}
      <circle cx="60" cy="60" r="13" fill="currentColor" opacity="0.95" />
    </svg>
  );
}
