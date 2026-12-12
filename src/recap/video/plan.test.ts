import { describe, expect, it, vi } from "vitest"
import type { Slide } from "../slides"

vi.mock("./renderFrames", () => ({ mapDurationMs: (miles: number) => 2000 + miles }))

import { buildPlan, FPS, INTRO_SECONDS, locateFrame, MAX_SECONDS } from "./plan"

const slide = (id: string, mapMiles?: number) => ({ id, mapMiles }) as unknown as Slide
const slides = [slide("a"), slide("b", 100), slide("c"), slide("d", 500)]

describe("buildPlan", () => {
  it("is empty for an empty selection", () => {
    const plan = buildPlan(slides, new Set(), true)
    expect(plan).toEqual({ clips: [], totalFrames: 0, seconds: 0 })
  })

  it("keeps slide order, skips unselected, and puts the map first", () => {
    const plan = buildPlan(slides, new Set(["d", "b", "a"]), true)
    expect(plan.clips.map((c) => `${c.slideIndex}:${c.kind}`)).toEqual([
      "0:slide",
      "1:map",
      "1:slide",
      "3:map",
      "3:slide",
    ])
    const map = plan.clips[1]
    expect(map.frames).toBe(Math.round((2.1 + 0.8) * FPS))
    expect(plan.clips[0].frames).toBe(96)
    expect(plan.totalFrames).toBe(plan.clips.reduce((s, c) => s + c.frames, 0))
    expect(plan.seconds).toBe(plan.totalFrames / FPS)
  })

  it("leaves maps out when asked", () => {
    const plan = buildPlan(slides, new Set(["b", "d"]), false)
    expect(plan.clips.every((c) => c.kind === "slide")).toBe(true)
    expect(plan.clips).toHaveLength(2)
  })
})

describe("length limit", () => {
  it("makes the intro slide half a second shorter", () => {
    const plan = buildPlan([slide("intro"), slide("a")], new Set(["intro", "a"]), false)
    expect(plan.clips[0].frames).toBe(Math.round(INTRO_SECONDS * FPS))
    expect(plan.clips[1].frames - plan.clips[0].frames).toBe(Math.round(0.5 * FPS))
  })

  it("never runs past 60 seconds, trimming slides before maps", () => {
    const many = Array.from({ length: 30 }, (_, i) => slide(`s${i}`))
    const plan = buildPlan(many, new Set(many.map((x) => (x as unknown as { id: string }).id)), false)
    expect(plan.seconds).toBeLessThanOrEqual(MAX_SECONDS)
  })

  it("shortens the map rides only when slides are already at their floor", () => {
    const heavy = Array.from({ length: 10 }, (_, i) => slide(`m${i}`, 9000))
    const plan = buildPlan(heavy, new Set(heavy.map((x) => (x as unknown as { id: string }).id)), true)
    expect(plan.seconds).toBeLessThanOrEqual(MAX_SECONDS)
    expect(plan.clips.every((c) => c.frames > 0)).toBe(true)
  })
})

describe("locateFrame", () => {
  const plan = buildPlan(slides, new Set(["a", "b"]), true)
  it("finds the clip and offset", () => {
    expect(locateFrame(plan, 0)).toMatchObject({ clipIndex: 0, frameInClip: 0 })
    expect(locateFrame(plan, 95)).toMatchObject({ clipIndex: 0, frameInClip: 95 })
    expect(locateFrame(plan, 96)).toMatchObject({ clipIndex: 1, frameInClip: 0 })
    const last = locateFrame(plan, plan.totalFrames - 1)
    expect(last.clipIndex).toBe(plan.clips.length - 1)
    expect(last.frameInClip).toBe(last.clip.frames - 1)
  })
})
