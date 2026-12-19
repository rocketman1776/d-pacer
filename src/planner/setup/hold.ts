// Keeping things still while the ruler is open (DPA-7 fix round 1).

/**
 * How to keep a tapped mode tile where it was after the sentence above it reflowed by `delta` px
 * (positive: the tile moved down). Moving up is undone by holding the sentence's height (`lock` px more);
 * moving down by scrolling down (`scroll` px), with `extra` px of room added below when the page is too
 * short to scroll that far.
 */
export function holdTile(delta: number, scrollY: number, maxScroll: number, toStick = Infinity) {
  if (!(Math.abs(delta) >= 0.5)) return { lock: 0, scroll: 0, extra: 0, shift: 0 };
  if (delta < 0) return { lock: -delta, scroll: 0, extra: 0, shift: 0 };
  // A sticky desktop column (`toStick`: px of scrolling before it sticks, 0 once stuck) scrolls the page only
  // until it sticks; the rest moves the column itself (`shift`), so the plan beside it stays put.
  const scroll = Math.min(delta, Math.max(0, toStick));
  return { lock: 0, scroll, extra: Math.max(0, scrollY + scroll - Math.max(0, maxScroll)), shift: delta - scroll };
}

/** The tallest the help text has been while the ruler is open, so a line leaving doesn't move the tiles. */
export function holdHeight(tallest: number, natural: number) {
  return Math.max(tallest, natural);
}

/**
 * How much of a desktop column's lift (px moved up by a transform) may stay: never so much that the
 * column's top goes above the header's bottom. `unlifted` is where the column's top would be without it.
 * Only ever gives lift back; below half a pixel, or with the whole header on screen, it is all given back.
 */
export function liftAllowed(lift: number, unlifted: number, headerBottom: number, headerTop = -Infinity) {
  // The whole header back on screen (the top of the page): the column goes back where it belongs.
  if (headerTop >= 0) return 0;
  const room = Math.max(0, unlifted - headerBottom);
  const next = Math.min(lift, room);
  return next < 0.5 ? 0 : next;
}
