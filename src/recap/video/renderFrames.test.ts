import { describe, expect, it } from "vitest"
import { driveMs } from "../routeMap"
import { mapDurationMs } from "./renderFrames"

describe("mapDurationMs", () => {
  it("is the drive plus the 1500 ms pull-back", () => {
    for (const miles of [0, 50, 500, 2800, 12000]) {
      expect(mapDurationMs(miles)).toBe(driveMs(miles) + 1500)
    }
  })
  it("never shrinks as miles grow", () => {
    let last = 0
    for (const miles of [0, 100, 1000, 5000, 20000, 90000]) {
      const ms = mapDurationMs(miles)
      expect(ms).toBeGreaterThanOrEqual(last)
      last = ms
    }
  })
})
