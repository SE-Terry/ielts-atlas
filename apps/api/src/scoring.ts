import type { Answer } from "../../../packages/contracts";
export type Item = { id: string; group_id: string; answer: string; explanation: string | null };
const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
function expand(raw: string): string[] {
  const match = /\(([^()]+)\)/.exec(raw);
  if (!match) return [normalize(raw)];
  const choices = match[1].split("/");
  if (match[1] === "-") choices.push(" ");
  else if (choices.length === 1) choices.push("");
  return choices.flatMap((x) => expand(raw.replace(match[0], x)));
}
function alternatives(raw: string): string[] {
  const s = raw.split(/\n+Alternative answers/i)[0].trim();
  const code = /^([A-Z])\s*■|^([ivx]+)\s{2,}/.exec(s);
  if (code) return [normalize(code[1] ?? code[2])];
  if (/^0\.[57]/.test(s) && s.includes("metre")) {
    const wide = s.startsWith("0.75");
    const suffix = wide ? ["", " wide"] : ["", " high", " deep"];
    const nums = wide
      ? ["0.75", "¾", ...expand("three(-)quarter(s) (of) (a)")]
      : ["0.5", "½", ...expand("(a) half (a)")];
    const units = nums.flatMap((n) => ["m", "metre", "metres", "meter", "meters"].map((u) => `${n} ${u}`));
    return [...units, ...expand(`${wide ? "75" : "50"} cm(s)`)].flatMap((x) => suffix.map((y) => x + y));
  }
  return s
    .replace("07/01/2017", "07§01§2017")
    .replace("a/the", "a§the")
    // One time of day printed as "3.30 / three thirty / ½ / half 3 / three": the fraction and "half" go with the hour.
    .replace("1/2 / half 3 / three", "1§2 3/1§2 three/½ 3/½ three/half 3/half three")
    .replace("South African tunneling/tunnelling", "South African tunneling/South African tunnelling")
    .replace("infrared radiation/light", "infrared radiation/infrared light")
    .replace("(the) (public) library/libraries", "(the) (public) library/(the) (public) libraries")
    .replace("(photographic) film/negative(s)", "(photographic) film/(photographic) negative(s)")
    .replace("damaged paper/wrapping", "damaged paper/damaged wrapping")
    .split(/\/+| ■ | or /)
    .flatMap((x) => expand(x.replaceAll("§", "/")));
}
// Source keys mix full and abbreviated Boolean labels (TRUE/T, NOT GIVEN/NG).
// Both spellings name the same answer, so compare them in one canonical form.
const labels: Record<string, string> = { t: "true", f: "false", ng: "not given" };
const label = (s: string) => labels[s] ?? s;
const isLabel = (s: string) => ["true", "false", "not given"].includes(label(s));
export function compareList(actual: string[], expected: string[], ordered: boolean) {
  const norm = (a: string[]) => (ordered ? a.map(normalize) : a.map(normalize).sort());
  return JSON.stringify(norm(actual)) === JSON.stringify(norm(expected));
}
export function score(items: Item[], submitted: Record<string, Answer>) {
  const used = new Map<string, Set<number>>();
  const details = items.map(({ id, group_id, answer, explanation }) => {
    const input = Object.hasOwn(submitted, id) ? submitted[id] : null;
    const value = input?.value;
    const normalized = Array.isArray(value) ? value.map(normalize) : normalize(String(value ?? ""));
    let correct = false,
      rule = "explicit alternatives";
    if (/^in either order/i.test(answer)) {
      rule = "paired selection";
      const key = group_id + answer;
      const taken = used.get(key) ?? new Set<number>();
      const index = answer
        .split("\n")
        .slice(1)
        .findIndex(
          (s, i) => !taken.has(i) && typeof normalized === "string" && alternatives(s).includes(normalized),
        );
      correct = index >= 0;
      if (correct) taken.add(index);
      used.set(key, taken);
    } else if (answer.endsWith("(all required; any order)")) {
      rule = "unordered list";
      correct = compareList(
        Array.isArray(normalized) ? normalized : normalized.split(","),
        answer.split(" (")[0].split(","),
        false,
      );
    } else if (typeof normalized === "string") {
      const actual = answer === "1,700" ? normalized.replace(/^1,700$/, "1700") : normalized;
      const keys = alternatives(answer);
      correct =
        answer === "1,700"
          ? actual === "1700"
          : keys.includes(actual) ||
            (keys.length === 1 && isLabel(keys[0]) && label(keys[0]) === label(actual));
    }
    return { id, input, normalized, answer, explanation, rule, correct, points: Number(correct) };
  });
  return { version: 2, raw: details.filter((d) => d.correct).length, maximum: items.length, details };
}
