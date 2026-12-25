/**
 * Which tours a learner has seen, kept on this device like the theme. The name of the entry holds a short code
 * made from the account's address, so two learners on one computer each have their own; the address is not in it.
 */
export function markKey(email: string) {
  let h = 0x811c9dc5;
  for (const c of email.trim().toLowerCase()) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 0x01000193);
  return `atlas-walkthrough:${(h >>> 0).toString(36)}`;
}

export type Marks = Record<string, true>;
export function readMarks(key: string): Marks {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Marks) : {};
  } catch {
    return {};
  }
}
export function addMark(key: string, id: string): Marks {
  const next = { ...readMarks(key), [id]: true as const };
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Private window or full storage: the tour simply counts as not seen.
  }
  return next;
}

/** A learner who has not done anything yet. Someone who already works with Atlas needs no first steps. */
export const isNew = (a: { sessions: number; cards: number; plan: boolean }) => !a.sessions && !a.cards && !a.plan;
