import { useEffect, useMemo, useRef, useState } from "react"
import type { RouteMapData } from "./routeMap"
import type { Slide } from "./slides"
import { canEncodeMp4, encodeMp4 } from "./video/encodeMp4"
import { buildPlan, FPS, locateFrame, MAP_FPS, OUT_H, OUT_W } from "./video/plan"
import { createSlideRenderer, mapDurationMs } from "./video/renderFrames"

type Props = {
  slides: Slide[]
  mapData: RouteMapData | null
  year: string | number
  onClose: () => void
  onShareText: () => void
}

type Stage =
  | { name: "pick" }
  | { name: "rendering"; percent: number }
  | { name: "done"; file: File }
  | { name: "unsupported" }
  | { name: "error"; message: string }

const isAbort = (err: unknown) => err instanceof DOMException && err.name === "AbortError"

/** Ask the browser to keep the screen on. Never throws: no API, a denied request or a hidden page all give null. */
async function requestScreenLock(): Promise<WakeLockSentinel | null> {
  try {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator) || !navigator.wakeLock) return null
    if (document.visibilityState !== "visible") return null
    return await navigator.wakeLock.request("screen")
  } catch {
    return null
  }
}

/** "about 35 s left" under 90 seconds, "about 2 min left" above. */
function formatTimeLeft(seconds: number): string {
  if (seconds < 5) return "almost done"
  if (seconds < 90) {
    const rounded = seconds < 20 ? Math.round(seconds) : Math.round(seconds / 5) * 5
    return `about ${rounded} s left`
  }
  return `about ${Math.max(2, Math.round(seconds / 60))} min left`
}

/** Wait this long, or for this share of the frames, before the first time-left guess. */
const ETA_MIN_MS = 2000
const ETA_MIN_SHARE = 0.05
/** Update the time-left text at most this often. */
const ETA_EVERY_MS = 500

/** Share slide last, in the list as the year summary. */
function labelFor(slide: Slide): string {
  return slide.view.kind === "share" ? "Year summary" : slide.kicker
}

export default function ShareDialog({ slides, mapData, year, onClose, onShareText }: Props) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(slides.map((s) => s.id)))
  const [includeMaps, setIncludeMaps] = useState(true)
  const [stage, setStage] = useState<Stage>({ name: "pick" })
  const dialogRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const urlRef = useRef<string | null>(null)
  const [timeLeft, setTimeLeft] = useState<string | null>(null)
  // Rendering bookkeeping lives in refs so the progress callback and the visibility listener see current values.
  const renderingRef = useRef(false)
  const wakeRef = useRef<WakeLockSentinel | null>(null)
  const timingRef = useRef({ start: 0, hiddenAt: 0, hiddenMs: 0, lastShown: 0, smoothed: -1 })

  const acquireWakeLock = async () => {
    if (!renderingRef.current) return
    if (wakeRef.current && !wakeRef.current.released) return
    const sentinel = await requestScreenLock()
    if (!sentinel) return
    if (!renderingRef.current || (wakeRef.current && !wakeRef.current.released)) {
      sentinel.release().catch(() => {})
      return
    }
    wakeRef.current = sentinel
  }
  const releaseWakeLock = () => {
    const sentinel = wakeRef.current
    wakeRef.current = null
    if (sentinel && !sentinel.released) sentinel.release().catch(() => {})
  }
  const acquireRef = useRef(acquireWakeLock)
  acquireRef.current = acquireWakeLock
  const releaseRef = useRef(releaseWakeLock)
  releaseRef.current = releaseWakeLock

  // The browser drops the wake lock when the page is hidden; take it again on return while still rendering.
  // Time spent hidden is left out of the time-left estimate, since drawing stalls while the page is hidden.
  useEffect(() => {
    const onVisibility = () => {
      const timing = timingRef.current
      if (document.visibilityState === "hidden") {
        if (renderingRef.current) timing.hiddenAt = performance.now()
        return
      }
      if (timing.hiddenAt) {
        timing.hiddenMs += performance.now() - timing.hiddenAt
        timing.hiddenAt = 0
      }
      if (renderingRef.current) void acquireRef.current()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      renderingRef.current = false
      releaseRef.current()
    }
  }, [])

  const trackProgress = (done: number, total: number) => {
    const timing = timingRef.current
    const now = performance.now()
    if (now - timing.lastShown < ETA_EVERY_MS) return
    const elapsed = now - timing.start - timing.hiddenMs - (timing.hiddenAt ? now - timing.hiddenAt : 0)
    if (done <= 0 || done >= total) return
    if (elapsed < ETA_MIN_MS && done / total < ETA_MIN_SHARE) return
    const raw = ((elapsed / done) * (total - done)) / 1000
    timing.smoothed = timing.smoothed < 0 ? raw : timing.smoothed * 0.7 + raw * 0.3
    timing.lastShown = now
    setTimeLeft(formatTimeLeft(timing.smoothed))
  }

  const ordered = useMemo(() => {
    const rest = slides.filter((s) => s.view.kind !== "share")
    const share = slides.filter((s) => s.view.kind === "share")
    return [...rest, ...share]
  }, [slides])
  const anyMap = slides.some((s) => s.mapMiles != null) && mapData != null
  const plan = useMemo(
    () => buildPlan(slides, selected, includeMaps && anyMap),
    [slides, selected, includeMaps, anyMap],
  )
  const [thumbs, setThumbs] = useState<Record<string, string>>({})

  // Draw a small picture of every slide, one at a time, so the picker can show what each one looks like.
  useEffect(() => {
    let stopped = false
    const renderer = createSlideRenderer({ slides, mapData })
    void (async () => {
      for (let i = 0; i < slides.length && !stopped; i++) {
        const canvas = document.createElement("canvas")
        canvas.width = 216
        canvas.height = 384
        const ctx = canvas.getContext("2d")
        if (!ctx) continue
        try {
          await renderer.draw(i, ctx)
        } catch {
          continue
        }
        if (stopped) break
        const url = canvas.toDataURL("image/jpeg", 0.82)
        setThumbs((prev) => ({ ...prev, [slides[i].id]: url }))
      }
    })()
    return () => {
      stopped = true
      renderer.dispose()
    }
  }, [slides, mapData])

  const close = () => {
    abortRef.current?.abort()
    onClose()
  }
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== "Tab" || !dialogRef.current) return
      const items = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(
          "input:not(:disabled), button:not(:disabled)",
        ),
      ]
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      abortRef.current?.abort()
      previous?.focus?.()
      const url = urlRef.current
      if (url) window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    }
  }, [])

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const download = (file: File) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    const url = URL.createObjectURL(file)
    urlRef.current = url
    const link = document.createElement("a")
    link.href = url
    link.download = file.name
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const save = async () => {
    if (!plan.totalFrames) return
    try {
      if (!(await canEncodeMp4(OUT_W, OUT_H))) {
        setStage({ name: "unsupported" })
        return
      }
    } catch {
      setStage({ name: "unsupported" })
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setStage({ name: "rendering", percent: 0 })
    setTimeLeft(null)
    timingRef.current = { start: performance.now(), hiddenAt: 0, hiddenMs: 0, lastShown: 0, smoothed: -1 }
    renderingRef.current = true
    void acquireWakeLock()
    const renderer = createSlideRenderer({ slides, mapData })
    let cacheKey = ""
    let cache: HTMLCanvasElement | null = null
    let lastPercent = 0
    try {
      const blob = await encodeMp4({
        width: OUT_W,
        height: OUT_H,
        fps: FPS,
        totalFrames: plan.totalFrames,
        signal: controller.signal,
        onProgress: (done) => {
          // Re-render the dialog only when the shown percent moves, not on every frame.
          const percent = Math.min(99, Math.floor((done / plan.totalFrames) * 100))
          if (percent !== lastPercent) {
            lastPercent = percent
            setStage({ name: "rendering", percent })
          }
          trackProgress(done, plan.totalFrames)
        },
        drawFrame: async (index, ctx) => {
          const { clip, clipIndex, frameInClip } = locateFrame(plan, index)
          // A static slide is drawn once and repeated. A map ride is drawn at MAP_FPS, each picture
          // repeated to fill the video's frame rate; the hold at the end is one picture.
          let key = `slide:${clipIndex}`
          let mapMs: number | undefined
          if (clip.kind === "map") {
            const miles = slides[clip.slideIndex].mapMiles ?? 0
            const step = Math.max(1, Math.round(FPS / MAP_FPS))
            const shown = Math.floor(frameInClip / step) * step
            mapMs = Math.min((shown * 1000) / FPS, mapDurationMs(miles))
            key = `map:${clipIndex}:${mapMs}`
          }
          if (cacheKey !== key || !cache) {
            const canvas = cache ?? document.createElement("canvas")
            canvas.width = ctx.canvas.width
            canvas.height = ctx.canvas.height
            const cacheCtx = canvas.getContext("2d")
            if (!cacheCtx) throw new Error("Could not draw the slide.")
            await renderer.draw(clip.slideIndex, cacheCtx, mapMs == null ? undefined : { mapMs })
            cache = canvas
            cacheKey = key
          }
          ctx.drawImage(cache, 0, 0)
        },
      })
      const file = new File([blob], `dpacer-recap-${year}.mp4`, { type: "video/mp4" })
      setStage({ name: "done", file })
      download(file)
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) setStage({ name: "pick" })
      else
        setStage({
          name: "error",
          message:
            "Something went wrong while making the video. Try fewer slides, or turn off the map road trips.",
        })
    } finally {
      renderingRef.current = false
      releaseWakeLock()
      setTimeLeft(null)
      renderer.dispose()
      cache = null
      abortRef.current = null
    }
  }

  const shareFile = async (file: File) => {
    try {
      await navigator.share({ files: [file], title: "My Garmin recap" })
    } catch (err) {
      if (!isAbort(err)) setStage({ name: "error", message: "Sharing didn't work. Use Save again instead." })
    }
  }

  const canShareFile = (file: File) => {
    try {
      return !!navigator.canShare?.({ files: [file] })
    } catch {
      return false
    }
  }

  return (
    <div
      className="rs-share-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div
        className="rs-share-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rs-share-title"
        ref={dialogRef}
      >
        <h2 id="rs-share-title" className="rs-share-title">
          Save your recap as a video
        </h2>

        {stage.name === "pick" || stage.name === "error" || stage.name === "unsupported" ? (
          <>
            <div className="rs-share-bulk">
              <button
                type="button"
                onClick={() => setSelected(new Set(slides.map((s) => s.id)))}
              >
                Select all
              </button>
              <button type="button" onClick={() => setSelected(new Set())}>
                Select none
              </button>
            </div>
            <div className="rs-pick-film">
              {ordered.map((slide, n) => (
                <SlideTile
                  key={slide.id}
                  slide={slide}
                  thumb={thumbs[slide.id]}
                  on={selected.has(slide.id)}
                  number={n + 1}
                  onToggle={() => toggle(slide.id)}
                />
              ))}
            </div>
            {anyMap ? (
              <label className="rs-share-maps">
                <input
                  type="checkbox"
                  checked={includeMaps}
                  onChange={(event) => setIncludeMaps(event.target.checked)}
                />
                <span className="rs-share-name">Include the map road trips</span>
              </label>
            ) : null}
            <p className="rs-share-meta">
              About {Math.round(plan.seconds)} seconds · 1080 x 1920 MP4 · Instagram Story size
            </p>
            {stage.name === "unsupported" ? (
              <div className="rs-share-msg" role="alert">
                <p>Your browser can't save video. Try Chrome, Edge or Safari on a recent version.</p>
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onShareText()
                  }}
                >
                  Copy text instead
                </button>
              </div>
            ) : null}
            {stage.name === "error" ? (
              <p className="rs-share-msg" role="alert">
                {stage.message}
              </p>
            ) : null}
            <div className="rs-share-actions">
              <button type="button" onClick={close}>
                Close
              </button>
              <button
                type="button"
                className="rs-share-primary"
                disabled={!plan.totalFrames}
                onClick={() => void save()}
              >
                Save video
              </button>
            </div>
          </>
        ) : null}

        {stage.name === "rendering" ? (
          <>
            <p className="rs-share-meta">
              <span role="status" aria-live="polite">
                Rendering {stage.percent}%
              </span>
              {timeLeft ? <span className="rs-share-eta"> · {timeLeft}</span> : null}
            </p>
            <progress
              className="rs-share-bar"
              max={100}
              value={stage.percent}
              aria-label="Rendering progress"
            />
            <p className="rs-share-meta">Keep this tab open and your screen on until it finishes.</p>
            <div className="rs-share-actions">
              <button type="button" onClick={() => abortRef.current?.abort()}>
                Cancel
              </button>
            </div>
          </>
        ) : null}

        {stage.name === "done" ? (
          <>
            <p className="rs-share-meta" role="status">
              Your video is saved as {stage.file.name}.
            </p>
            <div className="rs-share-actions">
              <button type="button" onClick={close}>
                Close
              </button>
              <button type="button" onClick={() => download(stage.file)}>
                Save again
              </button>
              {canShareFile(stage.file) ? (
                <button
                  type="button"
                  className="rs-share-primary"
                  onClick={() => void shareFile(stage.file)}
                >
                  Share…
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}

function SlideTile({
  slide,
  thumb,
  on,
  number,
  onToggle,
}: {
  slide: Slide
  thumb?: string
  on: boolean
  number?: number
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className={on ? "rs-pk is-on" : "rs-pk"}
      aria-pressed={on}
      aria-label={`${labelFor(slide)}${on ? ", included" : ", left out"}`}
      onClick={onToggle}
    >
      <span className="rs-pk-art">
        {thumb ? <img src={thumb} alt="" draggable={false} /> : <i className="rs-pk-wait" />}
        <b className="rs-pk-check" aria-hidden="true">{on ? "✓" : ""}</b>
        {number != null ? <em className="rs-pk-num">{number}</em> : null}
        {slide.mapMiles != null ? <em className="rs-pk-map">+ map</em> : null}
      </span>
      <span className="rs-pk-name">{labelFor(slide)}</span>
    </button>
  )
}
