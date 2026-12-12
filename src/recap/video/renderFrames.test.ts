import { describe, expect, it } from "vitest"
import { driveMs } from "../routeMap"
import { latinFacesOnly, mapDurationMs } from "./renderFrames"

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

describe("latinFacesOnly", () => {
  const face = (range: string) => `@font-face { font-family: "Inter"; src: url(x); unicode-range: ${range}; }`
  it("keeps the Latin and Latin-extended faces and drops the rest", () => {
    const css = [
      face("U+460-52F, U+1C80-1C8A"),
      face("U+1F00-1FFF"),
      face("U+100-2BA, U+2BD-2C5"),
      face("U+0-FF, U+131, U+152-153"),
    ].join("\n")
    const out = latinFacesOnly(css)
    expect(out).toContain("U+0-FF")
    expect(out).toContain("U+100-2BA")
    expect(out).not.toContain("U+460-52F")
    expect(out).not.toContain("U+1F00-1FFF")
  })
  it("keeps faces without a range, and leaves CSS alone if nothing would be kept", () => {
    expect(latinFacesOnly(face("U+1F00-1FFF"))).toContain("U+1F00-1FFF")
    const plain = '@font-face { font-family: "X"; src: url(y); }'
    expect(latinFacesOnly(plain)).toBe(plain)
  })
})
