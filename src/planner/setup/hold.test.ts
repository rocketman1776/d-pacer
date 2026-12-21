import { describe, expect, it } from "vitest";
import { holdHeight, holdTile, liftAllowed } from "./hold";

describe("holdTile", () => {
  it("does nothing when the tile didn't move", () => {
    expect(holdTile(0, 100, 500)).toEqual({ lock: 0, scroll: 0, extra: 0, shift: 0 });
    expect(holdTile(0.3, 100, 500)).toEqual({ lock: 0, scroll: 0, extra: 0, shift: 0 });
  });

  it("holds the sentence's height when the tile moved up (a line left the sentence)", () => {
    expect(holdTile(-45, 0, 0)).toEqual({ lock: 45, scroll: 0, extra: 0, shift: 0 });
  });

  it("scrolls down with the tile when it moved down (a line joined the sentence)", () => {
    expect(holdTile(45, 200, 900)).toEqual({ lock: 0, scroll: 45, extra: 0, shift: 0 });
  });

  it("adds room below when the page can't scroll that far (a short page at 1280)", () => {
    expect(holdTile(72, 0, 0)).toEqual({ lock: 0, scroll: 72, extra: 72, shift: 0 });
    expect(holdTile(72, 0, 30)).toEqual({ lock: 0, scroll: 72, extra: 42, shift: 0 });
    expect(holdTile(72, 10, -5)).toEqual({ lock: 0, scroll: 72, extra: 82, shift: 0 });
  });
});

describe("holdTile on a sticky desktop column", () => {
  it("moves only the column once it is stuck: the page doesn't scroll", () => {
    expect(holdTile(71, 500, 2000, 0)).toEqual({ lock: 0, scroll: 0, extra: 0, shift: 71 });
  });

  it("scrolls only until the column sticks, then moves the column", () => {
    expect(holdTile(72, 0, 900, 30)).toEqual({ lock: 0, scroll: 30, extra: 0, shift: 42 });
    expect(holdTile(72, 0, 900, 96)).toEqual({ lock: 0, scroll: 72, extra: 0, shift: 0 });
  });

  it("holds a shorter sentence's height, sticky or not", () => {
    expect(holdTile(-40, 500, 2000, 0)).toEqual({ lock: 40, scroll: 0, extra: 0, shift: 0 });
  });
});

describe("holdHeight", () => {
  it("never lets the help text get shorter while the ruler is open", () => {
    expect(holdHeight(0, 60)).toBe(60);
    expect(holdHeight(60, 40)).toBe(60);
    expect(holdHeight(60, 80)).toBe(80);
  });
});

describe("liftAllowed", () => {
  it("keeps the whole lift while the header is far off screen", () => {
    // Stuck at 24 px, header bottom 421 px above the window: room for 445.
    expect(liftAllowed(71, 24, -421)).toBe(71);
  });

  it("gives lift back as the header comes down, so the column stops at its bottom", () => {
    expect(liftAllowed(71, 24, -21)).toBe(45);
    expect(liftAllowed(71, 24, 10)).toBe(14);
  });

  it("gives it all back at the top of the page, and never adds any", () => {
    expect(liftAllowed(71, 120, 79, -1)).toBe(41);
    expect(liftAllowed(71, 120, 79, 0)).toBe(0);
    expect(liftAllowed(71, 79, 79)).toBe(0);
    expect(liftAllowed(10, 24, -500)).toBe(10);
    expect(liftAllowed(0.4, 24, 0)).toBe(0);
  });
});
