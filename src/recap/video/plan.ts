import type { Slide } from "../slides"
import { mapDurationMs } from "./renderFrames"

export const FPS = 30
/** Map rides are drawn at half the video's rate, each picture shown twice, to save rendering time. */
export const MAP_FPS = 15
/** Hold for a normal slide, and for a distance slide's numbers. */
export const SLIDE_SECONDS = 3.2
/** The top 5 opener is a half second shorter. */
export const INTRO_SECONDS = SLIDE_SECONDS - 0.5
/**
 * Instagram Stories cut at 60 seconds. Stay a second under, so players that round up
 * (59.6 s shows as 1:00) still show the video as under a minute.
 */
export const MAX_SECONDS = 59
/** Slides are never trimmed below this to fit the limit. */
const MIN_SLIDE_SECONDS = 1.5
/** The map is held this long after it settles. */
export const MAP_HOLD_SECONDS = 0.8
export const OUT_W = 1080
export const OUT_H = 1920

export type Clip = { slideIndex: number; kind: "slide" | "map"; frames: number }
export type Plan = { clips: Clip[]; totalFrames: number; seconds: number }

export function buildPlan(
  slides: Slide[],
  selected: ReadonlySet<string>,
  includeMaps: boolean,
): Plan {
  const clips: Clip[] = []
  slides.forEach((slide, slideIndex) => {
    if (!selected.has(slide.id)) return
    if (includeMaps && slide.mapMiles != null) {
      clips.push({
        slideIndex,
        kind: "map",
        frames: Math.round((mapDurationMs(slide.mapMiles) / 1000 + MAP_HOLD_SECONDS) * FPS),
      })
    }
    const hold = slide.id === "intro" ? INTRO_SECONDS : SLIDE_SECONDS
    clips.push({ slideIndex, kind: "slide", frames: Math.round(hold * FPS) })
  })
  fitToLimit(clips)
  const totalFrames = clips.reduce((sum, clip) => sum + clip.frames, 0)
  return { clips, totalFrames, seconds: totalFrames / FPS }
}

export function locateFrame(
  plan: Plan,
  frame: number,
): { clip: Clip; clipIndex: number; frameInClip: number } {
  let start = 0
  for (let clipIndex = 0; clipIndex < plan.clips.length; clipIndex++) {
    const clip = plan.clips[clipIndex]
    if (frame < start + clip.frames) return { clip, clipIndex, frameInClip: frame - start }
    start += clip.frames
  }
  const clipIndex = plan.clips.length - 1
  if (clipIndex < 0) throw new RangeError("The plan has no clips.")
  const clip = plan.clips[clipIndex]
  return { clip, clipIndex, frameInClip: clip.frames - 1 }
}

/**
 * Keep the video within MAX_SECONDS. The slides give up time first (down to a floor), then, only if
 * that isn't enough, the map rides shorten too.
 */
function fitToLimit(clips: Clip[]): void {
  const limit = MAX_SECONDS * FPS
  const total = () => clips.reduce((sum, clip) => sum + clip.frames, 0)
  if (total() <= limit) return
  const shrink = (kind: Clip["kind"], floor: number) => {
    const group = clips.filter((clip) => clip.kind === kind)
    const groupFrames = group.reduce((sum, clip) => sum + clip.frames, 0)
    if (!groupFrames) return
    const target = Math.max(0, groupFrames - (total() - limit))
    const factor = target / groupFrames
    for (const clip of group) clip.frames = Math.max(floor, Math.floor(clip.frames * factor))
  }
  shrink("slide", Math.round(MIN_SLIDE_SECONDS * FPS))
  if (total() > limit) shrink("map", 1)
}
