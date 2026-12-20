import { describe, expect, it } from "vitest";
import {
  FLAG_LIFT,
  FLAG_SIZE,
  FLAG_TAG_GAP,
  TRACK_PX,
  barScale,
  clockFor,
  flagMeetsLine,
  flagsNearTag,
  paceText,
  snugFlagBox,
  unitWord,
  type Box,
} from "./format";

// Elapsed times follow the One line mock (app.js `longRace`): a race of an hour or more shows hours on
// every row, so the column lines up (0:08:01 … 3:30:00); a shorter race reads 25:30, never 0:25:30.
describe("clockFor (the Elapsed column and the print band)", () => {
  it("shows h:mm:ss on every row of a race of an hour or more", () => {
    const clock = clockFor({ finalTime: 12600, goalSeconds: 12600 });
    expect(clock(481)).toBe("0:08:01");
    expect(clock(3000)).toBe("0:50:00");
    expect(clock(12600)).toBe("3:30:00");
  });

  it("goes by the slower of the finish and the goal", () => {
    expect(clockFor({ finalTime: 3700, goalSeconds: 3500 })(600)).toBe("0:10:00");
    expect(clockFor({ finalTime: 3500, goalSeconds: 3700 })(600)).toBe("0:10:00");
  });

  it("shows m:ss for a race under an hour", () => {
    const clock = clockFor({ finalTime: 3000, goalSeconds: 3000 });
    expect(clock(386)).toBe("6:26");
    expect(clock(3000)).toBe("50:00");
  });
});

describe("paceText", () => {
  it("never turns a slow pace into a clock time", () => {
    expect(paceText(5999)).toBe("99:59");
  });
});

describe("barScale (taller bar, faster pace)", () => {
  it("makes the fastest pace the tallest bar and the slowest the shortest", () => {
    const { height } = barScale([600, 570, 540], 570);
    expect(height(540)).toBeGreaterThan(height(570));
    expect(height(570)).toBeGreaterThan(height(600));
    expect(height(540)).toBe(88);
    expect(height(600)).toBe(28);
  });

  it("puts the goal line inside the scale, between faster and slower bars", () => {
    const { height, goalLine } = barScale([600, 570, 540], 579);
    expect(goalLine).not.toBeNull();
    expect(goalLine!).toBeGreaterThan(height(600));
    expect(goalLine!).toBeLessThan(height(540));
  });

  it("widens the scale when the goal is outside the paces", () => {
    const { height, goalLine } = barScale([600, 590], 540);
    expect(goalLine).toBe(88);
    expect(height(590)).toBeLessThan(88);
  });

  it("keeps the goal line inside the chart when every bar equals goal (Steady pace)", () => {
    const { height, goalLine } = barScale([579, 579, 579], 579);
    expect(goalLine).toBe(height(579));
    expect(goalLine!).toBeGreaterThan(0);
    expect(goalLine!).toBeLessThan(100);
  });

  it("has no goal line without a goal", () => {
    expect(barScale([600, 570], 0).goalLine).toBeNull();
  });
});

describe("barScale.bar (on-goal bars sit on the line)", () => {
  // A narrow range: the half in km with an easy first km. 1 s off goal is ~5 px off the line by true height.
  const goal = 299;
  const paces = [329, 298, 298.2, 299.9, 300.4, 297.6, 297.5, 301.6];
  const { bar, height, goalLine } = barScale(paces, goal);

  it("draws every bar within 1.5 s of goal exactly at the goal line", () => {
    for (const p of [298, 298.2, 299, 299.9, 300.4, 297.6]) expect(bar(p)).toBe(goalLine);
    expect(height(298)).not.toBe(goalLine);
  });

  it("keeps faster and slower bars at their true heights, strictly above or below the line", () => {
    for (const p of [297.5, 290]) {
      expect(bar(p)).toBe(height(p));
      expect(bar(p)).toBeGreaterThan(goalLine!);
    }
    for (const p of [301.6, 329]) {
      expect(bar(p)).toBe(height(p));
      expect(bar(p)).toBeLessThan(goalLine!);
    }
  });

  it("uses true heights when there is no goal line", () => {
    const s = barScale([600, 601, 570], 0);
    expect(s.bar(601)).toBe(s.height(601));
  });
});

describe("unitWord", () => {
  it("names the unit under a bar", () => {
    expect(unitWord("mi")).toBe("mile");
    expect(unitWord("km")).toBe("km");
  });
});

describe("checkpoint flags and the goal tag (DPA-10)", () => {
  // A 174px track (as on the page) with the goal line at 57.1%, and the sticky tag 6-22px under the line at the left.
  const track = (left: number): Box => ({ left, right: left + 48, top: 0, bottom: 174 });
  const line = 174 - 0.571 * 174;
  const tag: Box = { left: 0, right: 76, top: line + 6, bottom: line + 22 };
  const gapTo = (a: Box, b: Box) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);

  it("sits a flag 3px over its bar, centred on it", () => {
    expect(snugFlagBox(track(100), 50)).toEqual({ left: 117, right: 131, top: 87 - FLAG_LIFT - FLAG_SIZE, bottom: 87 - FLAG_LIFT });
  });

  it("hops only a flag the tag covers, and drops it back once the bar scrolls clear", () => {
    // Mile 4 on a Finish faster marathon: its top sits about 38px under the line, so its flag would touch the tag.
    const h = 34.9;
    expect(flagsNearTag([{ row: 3, box: snugFlagBox(track(10), h) }], tag)).toEqual([3]);
    // The same bar scrolled past the tag's right end plus the gap: snug again.
    expect(flagsNearTag([{ row: 3, box: snugFlagBox(track(76 + FLAG_TAG_GAP - 17 + 1), h) }], tag)).toEqual([]);
    // A bar far below the tag, or on or over the goal line, never hops.
    expect(flagsNearTag([{ row: 1, box: snugFlagBox(track(10), 15) }, { row: 2, box: snugFlagBox(track(10), 57.1) }, { row: 5, box: snugFlagBox(track(10), 80) }], tag)).toEqual([]);
  });

  it("keeps every snug flag that does not hop at least 6px off the tag, at any bar height and scroll", () => {
    for (let left = -60; left <= 140; left += 2)
      for (let h = 28; h <= 88; h += 0.5) {
        const box = snugFlagBox(track(left), h);
        if (!flagsNearTag([{ row: 0, box }], tag).length) expect(gapTo(box, tag)).toBeGreaterThanOrEqual(FLAG_TAG_GAP);
      }
  });

  it("puts a hopped flag over the goal line, at least 6px off the tag", () => {
    const hopped = snugFlagBox(track(10), 57.1);
    expect(hopped.bottom).toBeLessThan(line);
    expect(gapTo(hopped, tag)).toBeGreaterThanOrEqual(FLAG_TAG_GAP);
  });
});

describe("a flag never sits on the goal line (DPA-10)", () => {
  const px = (pct: number) => (pct / 100) * TRACK_PX;
  const pct = (p: number) => (p / TRACK_PX) * 100;
  const line = 60; // % of the track: 104.4px up

  it("hops a flag whose bar top is 3 to 14px under the line (it would straddle the line)", () => {
    for (const under of [1, 3, 5, 8, 10, 14, 17])
      expect(flagMeetsLine(pct(px(line) - under), line), `${under}px under`).toBe(true);
  });

  it("keeps a flag snug when its bar is well under the line, or reaches it", () => {
    for (const under of [22, 25, 40]) expect(flagMeetsLine(pct(px(line) - under), line), `${under}px under`).toBe(false);
    expect(flagMeetsLine(line, line)).toBe(false);
    expect(flagMeetsLine(line + 5, line)).toBe(false);
    expect(flagMeetsLine(40, null)).toBe(false);
  });

  it("leaves every flag at least 3px from the 1.5px line, snug or hopped, at any bar height", () => {
    for (let lineAt = 28; lineAt <= 88; lineAt += 0.7)
      for (let h = 28; h <= 88; h += 0.1) {
        const linePx = px(Number(lineAt.toFixed(1)));
        const hop = flagMeetsLine(h, lineAt);
        const bottom = px(Number((hop ? Math.max(h, lineAt) : h).toFixed(1))) + FLAG_LIFT;
        const clear = bottom >= linePx + 3 - 1e-9 || bottom + FLAG_SIZE <= linePx - 1.5 - 3 + 1e-9;
        expect(clear, `line ${lineAt}% bar ${h.toFixed(1)}%`).toBe(true);
      }
  });

  it("puts a line-hopped flag over the line, so it can never meet the tag that hangs under it", () => {
    // The tag hangs 5px under the line (CSS margin-top), so anything wholly over the line is clear of it.
    for (let h = 50; h < 60; h += 0.1)
      if (flagMeetsLine(h, line)) expect(px(Math.max(h, line)) + FLAG_LIFT).toBeGreaterThan(px(line));
  });
});
