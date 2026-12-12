import { useEffect, useMemo, useRef, useState } from "react"
import type { RouteMapData } from "./routeMap"
import type { Slide } from "./slides"
import { canEncodeMp4, encodeMp4 } from "./video/encodeMp4"
import { buildPlan, FPS, locateFrame, OUT_H, OUT_W } from "./video/plan"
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
  const busy = stage.name === "rendering"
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
    const renderer = createSlideRenderer({ slides, mapData })
    let cacheKey = -1
    let cache: HTMLCanvasElement | null = null
    try {
      const blob = await encodeMp4({
        width: OUT_W,
        height: OUT_H,
        fps: FPS,
        totalFrames: plan.totalFrames,
        signal: controller.signal,
        onProgress: (done) =>
          setStage({
            name: "rendering",
            percent: Math.min(99, Math.floor((done / plan.totalFrames) * 100)),
          }),
        drawFrame: async (index, ctx) => {
          const { clip, clipIndex, frameInClip } = locateFrame(plan, index)
          if (clip.kind === "map") {
            const miles = slides[clip.slideIndex].mapMiles ?? 0
            const mapMs = Math.min((frameInClip * 1000) / FPS, mapDurationMs(miles))
            await renderer.draw(clip.slideIndex, ctx, { mapMs })
            return
          }
          // A static slide is rasterized once, then blitted for the rest of its frames.
          if (cacheKey !== clipIndex || !cache) {
            const canvas = document.createElement("canvas")
            canvas.width = ctx.canvas.width
            canvas.height = ctx.canvas.height
            const cacheCtx = canvas.getContext("2d")
            if (!cacheCtx) throw new Error("Could not draw the slide.")
            await renderer.draw(clip.slideIndex, cacheCtx)
            cache = canvas
            cacheKey = clipIndex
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
              {plan.seconds > 60 ? ". Instagram splits Stories longer than 60 seconds into parts, so pick fewer slides for one clip." : null}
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
            <p className="rs-share-meta" role="status" aria-live="polite">
              Rendering {stage.percent}%
            </p>
            <progress className="rs-share-bar" max={100} value={stage.percent} />
            <p className="rs-share-meta">Keep this tab open until it finishes.</p>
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
