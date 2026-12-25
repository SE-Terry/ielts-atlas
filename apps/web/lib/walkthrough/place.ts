import type { Box } from "@/lib/words";

type Size = { width: number; height: number };
const EDGE = 12;
const GAP = 14;
const AROUND = 8;
/** Narrower than this, the card is a sheet at the bottom or the top of the window. */
export const PHONE = 640;

/** The lit area: a little larger than the element, and never outside the window. */
export function lit(el: Box, view: Size): Box {
  const left = Math.min(Math.max(el.left - AROUND, 2), view.width - 2);
  const top = Math.min(Math.max(el.top - AROUND, 2), view.height - 2);
  const right = Math.max(left, Math.min(el.left + el.width + AROUND, view.width - 2));
  const bottom = Math.max(top, Math.min(el.top + el.height + AROUND, view.height - 2));
  return { left, top, width: right - left, height: bottom - top };
}

const between = (n: number, least: number, most: number) => Math.max(least, Math.min(n, Math.max(least, most)));

/** Beside the light when there is room, otherwise over the end of it that matters least. Always inside the window. */
export function cardAt(light: Box, card: Size, view: Size): { left: number; top: number } {
  const lowest = view.height - card.height - EDGE;
  const middle = between(light.left + light.width / 2 - card.width / 2, EDGE, view.width - card.width - EDGE);
  const right = light.left + light.width;
  const bottom = light.top + light.height;
  if (view.width < PHONE) {
    // A sheet at the bottom, or at the top when only there enough of the light stays free. Its beginning says most.
    const low = Math.max(EDGE, lowest);
    const freeAbove = Math.min(bottom, low - AROUND) - light.top;
    const freeBelow = bottom - Math.max(light.top, EDGE + card.height + AROUND);
    return { left: middle, top: freeAbove < 120 && freeBelow > freeAbove ? EDGE : low };
  }
  if (bottom + GAP <= lowest) return { left: middle, top: bottom + GAP };
  const beside = between(light.top, EDGE, lowest);
  if (right + GAP + card.width + EDGE <= view.width) return { left: right + GAP, top: beside };
  if (light.left - GAP - card.width >= EDGE) return { left: light.left - GAP - card.width, top: beside };
  if (light.top - GAP - card.height >= EDGE) return { left: middle, top: light.top - GAP - card.height };
  // No room beside it: in the corner where the card hides least, first the one where a text ends.
  const top = Math.max(EDGE, lowest - EDGE);
  const corners = [Math.max(EDGE, view.width - card.width - EDGE * 2), EDGE * 2].map((left) => ({ left, top }));
  const hidden = (at: { left: number }) => Math.max(0, Math.min(right, at.left + card.width) - Math.max(light.left, at.left));
  return hidden(corners[1]) < hidden(corners[0]) - 1 ? corners[1] : corners[0];
}
