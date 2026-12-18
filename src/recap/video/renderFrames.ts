import { createElement } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { getFontEmbedCSS, toSvg } from "html-to-image"
import MapIntro, { ZOOM_MS } from "../MapIntro"
import SlideView from "../SlideView"
import { driveMs, type RouteMapData } from "../routeMap"
import type { Slide } from "../slides"

export const FRAME_W = 504
export const FRAME_H = 896

/**
 * Instagram Story safe zone, in px of the 1080x1920 export frame. The progress bars and the
 * profile row cover about the top 250px; the reply bar and the like/share icons about the bottom 320px.
 * Everything the viewer must read stays between the two lines.
 */
export const SAFE_TOP_PX = 250
export const SAFE_BOTTOM_PX = 320
/** Extra room above the bottom line for what is painted outside an element's box: shadows, tilted labels. */
export const SAFE_BUFFER_PX = 24
const EXPORT_H = 1920
const SAFE_TOP = (SAFE_TOP_PX / EXPORT_H) * FRAME_H
const SAFE_BOTTOM = FRAME_H - ((SAFE_BOTTOM_PX + SAFE_BUFFER_PX) / EXPORT_H) * FRAME_H

export type SafeFit = { scale: number; shift: number; top: number; bottom: number }

/**
 * Fit a slide's content between the safe lines: its top-most piece (the kicker) starts at the top line,
 * and it shrinks only as much as needed for its last piece to end above the bottom line.
 */
function fitToSafeZone(slideEl: HTMLElement): SafeFit | null {
  slideEl.style.setProperty("--cap-s", "1")
  slideEl.style.setProperty("--cap-y", "0px")
  const skip = ".rs-bg, .rs-introA-bg, .rs-grain, .rs-sharebtn"
  let top = Infinity
  let bottom = -Infinity
  slideEl.querySelectorAll<Element>("*").forEach((el) => {
    if (el.closest(skip)) return
    if (el.closest("svg") && !(el instanceof SVGSVGElement)) return
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return
    const isLeaf =
      el instanceof SVGSVGElement ||
      el instanceof HTMLImageElement ||
      (el.children.length === 0 && (el.textContent ?? "").trim() !== "")
    if (!isLeaf && !(paintsItself(el) && r.height < FRAME_H * 0.5 && r.width < FRAME_W - 8)) return
    top = Math.min(top, r.top)
    bottom = Math.max(bottom, r.bottom)
  })
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return null
  const origin = slideEl.getBoundingClientRect().top
  top -= origin
  bottom -= origin
  const scale = Math.min(1, (SAFE_BOTTOM - SAFE_TOP) / (bottom - top))
  const shift = SAFE_TOP - scale * top
  slideEl.style.setProperty("--cap-s", String(scale))
  slideEl.style.setProperty("--cap-y", `${shift}px`)
  return { scale, shift, top: SAFE_TOP, bottom: SAFE_TOP + scale * (bottom - top) }
}

/** True for a box that draws something of its own: a fill, a border or a shadow (calendar cells, bars, cards). */
function paintsItself(el: Element): boolean {
  const css = getComputedStyle(el)
  const fill = css.backgroundColor
  const hasFill = fill !== "transparent" && !/rgba\(.*,\s*0\)$/.test(fill)
  return (
    hasFill ||
    css.backgroundImage !== "none" ||
    css.boxShadow !== "none" ||
    parseFloat(css.borderTopWidth) > 0 ||
    parseFloat(css.borderBottomWidth) > 0
  )
}

/** Last fit per slide, for checking the layout in tests and the preview. */
export const lastFits = new Map<number, SafeFit>()

/** How long the map ride plays for a slide's miles, in ms: the drive plus the pull-back, no hold. */
export function mapDurationMs(miles: number): number {
  return driveMs(miles) + ZOOM_MS
}

export type SlideRenderer = {
  draw(slideIndex: number, ctx: CanvasRenderingContext2D, opts?: { mapMs?: number }): Promise<void>
  dispose(): void
}

/**
 * Let the browser finish other work before going on. A message-channel task, not requestAnimationFrame
 * or setTimeout: those are slowed to about once a second when the tab isn't painting, which made every
 * frame of a video wait a full second.
 */
function yieldTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(null)
  })
}

type ShotOptions = NonNullable<Parameters<typeof toSvg>[1]> & {
  width: number
  height: number
  pixelRatio: number
}

/**
 * html-to-image's toCanvas, without its wait for an animation frame after the picture decodes
 * (the same slowdown as above). The SVG picture is loaded and decoded, then drawn at full size.
 */
async function capture(node: HTMLElement, options: ShotOptions): Promise<HTMLCanvasElement> {
  const url = await toSvg(node, options)
  const img = new Image()
  img.decoding = "async"
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error("Could not draw the slide."))
    img.src = url
  })
  try {
    await img.decode()
  } catch {
    // Loaded is enough to draw.
  }
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(options.width * options.pixelRatio)
  canvas.height = Math.round(options.height * options.pixelRatio)
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Could not draw the slide.")
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function createSlideRenderer(args: {
  slides: Slide[]
  mapData: RouteMapData | null
}): SlideRenderer {
  const { slides, mapData } = args
  const host = document.createElement("div")
  host.setAttribute("aria-hidden", "true")
  host.className = "recap-root is-play is-capture"
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;width:504px;height:896px;min-height:0;padding:0;overflow:hidden;pointer-events:none;"
  host.style.setProperty("--cap-top", `${SAFE_TOP}px`)
  host.style.setProperty("--cap-bottom", `${FRAME_H - SAFE_BOTTOM}px`)
  document.body.appendChild(host)
  const root = createRoot(host)
  let fontCss: Promise<string> | null = null
  let disposed = false
  // What is mounted now; a new slide waits for layout and fonts, later frames of the same map don't.
  let mounted = ""
  // The slide's background without the map, drawn once per map ride.
  const backgrounds = new Map<number, HTMLCanvasElement>()

  const noop = () => {}

  const draw: SlideRenderer["draw"] = async (slideIndex, ctx, opts) => {
    if (disposed) return
    const slide = slides[slideIndex]
    if (!slide) return
    const mapMs = opts?.mapMs
    const showMap = typeof mapMs === "number" && mapData != null && slide.mapMiles != null
    const tiles = slides.map((item, i) =>
      createElement("span", { key: item.id, className: i <= slideIndex ? "is-on" : "" }),
    )
    const body = showMap
      ? createElement(MapIntro, {
          data: mapData,
          miles: slide.mapMiles as number,
          kicker: slide.kicker,
          timeMs: mapMs,
        })
      : createElement(SlideView, { slide, onShare: noop })
    const tree = createElement(
      "div",
      { className: "rs-stage", style: { width: FRAME_W, height: FRAME_H } },
      createElement(
        "div",
        { className: `rs-phone theme-${slide.theme}` },
        createElement("div", { className: "rs-progress", "aria-hidden": "true" }, tiles),
        body,
      ),
    )
    // Never render from inside React's own render or effects (the slide picker starts drawing from an effect).
    await Promise.resolve()
    if (disposed) return
    flushSync(() => root.render(tree))
    const key = `${slideIndex}:${showMap}`
    if (key !== mounted) {
      await document.fonts.ready
      await yieldTask()
      mounted = key
    }
    const phone = host.querySelector<HTMLElement>(".rs-phone")
    if (!phone) return
    if (!fontCss) fontCss = getFontEmbedCSS(phone).then(latinFacesOnly).catch(() => "")
    const fontEmbedCSS = await fontCss
    const pixelRatio = Math.max(
      1,
      ctx.canvas.width / FRAME_W,
      ctx.canvas.height / FRAME_H,
    )
    if (showMap) {
      await drawMapFrame(phone, ctx, slideIndex, pixelRatio, fontEmbedCSS)
      return
    }
    if (!showMap) {
      const slideEl = phone.querySelector<HTMLElement>(".rs-slide")
      const fit = slideEl ? fitToSafeZone(slideEl) : null
      if (fit) lastFits.set(slideIndex, fit)
    }
    pinSvgPaint(phone)
    const shot = await capture(phone, {
      width: FRAME_W,
      height: FRAME_H,
      pixelRatio,
      fontEmbedCSS,
      style: { transform: "none" },
    })
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = "#000"
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.drawImage(shot, 0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.restore()
  }

  /**
   * A map frame in three layers, so the large map outlines are never turned into a picture:
   * the slide's background (once per ride), the map's shapes drawn straight onto the canvas,
   * then the labels, sign and odometer on top.
   */
  async function drawMapFrame(
    phone: HTMLElement,
    ctx: CanvasRenderingContext2D,
    slideIndex: number,
    pixelRatio: number,
    fontEmbedCSS: string,
  ) {
    const { width, height } = ctx.canvas
    const k = width / FRAME_W
    const shotOptions = { width: FRAME_W, height: FRAME_H, pixelRatio, fontEmbedCSS }

    let background = backgrounds.get(slideIndex)
    if (!background) {
      background = await capture(phone, {
        ...shotOptions,
        style: { transform: "none" },
        filter: (node) => !(node instanceof Element && node.classList.contains("rs-map")),
      })
      backgrounds.set(slideIndex, background)
    }

    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = "#000"
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(background, 0, 0, width, height)
    const radius = parseFloat(getComputedStyle(phone).borderTopLeftRadius) || 0
    ctx.beginPath()
    if (typeof ctx.roundRect === "function") ctx.roundRect(0, 0, width, height, radius * k)
    else ctx.rect(0, 0, width, height)
    ctx.clip()
    const origin = phone.getBoundingClientRect()
    phone.querySelectorAll<SVGPathElement>("svg.rs-map-svg path").forEach((path) => {
      const m = path.getScreenCTM()
      const d = path.getAttribute("d")
      if (!m || !d) return
      ctx.setTransform(k * m.a, k * m.b, k * m.c, k * m.d, k * (m.e - origin.left), k * (m.f - origin.top))
      paintPath(ctx, path, shapeFor(d))
    })
    ctx.restore()

    const labels = await capture(phone, {
      ...shotOptions,
      style: { transform: "none", background: "none" },
      filter: (node) => !(node instanceof SVGSVGElement && node.classList.contains("rs-map-svg")),
    })
    ctx.drawImage(labels, 0, 0, width, height)
  }

  return {
    draw,
    dispose() {
      if (disposed) return
      disposed = true
      // Unmount after the current React work, so disposing from an effect cleanup is safe.
      queueMicrotask(() => {
        root.unmount()
        host.remove()
      })
    },
  }
}

const SVG_PAINT = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
]

/**
 * The map is colored by CSS variables. When the slide is turned into a picture, those fills come out
 * solid black. Writing the resolved colors straight onto each shape keeps the map as it looks live.
 */
function pinSvgPaint(root: HTMLElement): void {
  root.querySelectorAll<SVGElement>("svg path, svg circle, svg line, svg rect, svg polyline").forEach((shape) => {
    const computed = getComputedStyle(shape)
    for (const name of SVG_PAINT) shape.setAttribute(name, computed.getPropertyValue(name))
  })
}

const shapes = new Map<string, Path2D>()

/** The map's outlines never change, so each is parsed once; the growing trail is parsed per frame. */
function shapeFor(d: string): Path2D {
  if (d.length < 4000) return new Path2D(d)
  let shape = shapes.get(d)
  if (!shape) {
    shape = new Path2D(d)
    shapes.set(d, shape)
  }
  return shape
}

/** Paint one SVG path the way the browser would, from its resolved colors and stroke settings. */
function paintPath(ctx: CanvasRenderingContext2D, path: SVGPathElement, shape: Path2D): void {
  const css = getComputedStyle(path)
  const opacity = parseFloat(css.opacity) || 0
  if (opacity <= 0 || css.display === "none" || css.visibility === "hidden") return
  if (css.fill && css.fill !== "none") {
    ctx.globalAlpha = opacity * num(css.fillOpacity, 1)
    ctx.fillStyle = css.fill
    ctx.fill(shape, css.fillRule === "evenodd" ? "evenodd" : "nonzero")
  }
  const lineWidth = num(css.strokeWidth, 1)
  if (css.stroke && css.stroke !== "none" && lineWidth > 0) {
    ctx.globalAlpha = opacity * num(css.strokeOpacity, 1)
    ctx.strokeStyle = css.stroke
    ctx.lineWidth = lineWidth
    ctx.lineCap = css.strokeLinecap as CanvasLineCap
    ctx.lineJoin = css.strokeLinejoin as CanvasLineJoin
    ctx.miterLimit = num(css.strokeMiterlimit, 4)
    const dashes =
      css.strokeDasharray && css.strokeDasharray !== "none"
        ? css.strokeDasharray.split(/[\s,]+/).map((part) => parseFloat(part)).filter((n) => n >= 0)
        : []
    ctx.setLineDash(dashes)
    ctx.lineDashOffset = num(css.strokeDashoffset, 0)
    ctx.stroke(shape)
    ctx.setLineDash([])
  }
  ctx.globalAlpha = 1
}

function num(value: string, fallback: number): number {
  const n = parseFloat(value)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Every frame carries its fonts with it, so keep only the Latin faces the recap's English text and
 * town names use. Dropping the Cyrillic, Greek and Vietnamese faces makes each frame far lighter.
 */
export function latinFacesOnly(css: string): string {
  const faces = css.match(/@font-face\s*{[^}]*}/g)
  if (!faces) return css
  const kept = faces.filter((face) => {
    const range = /unicode-range:\s*([^;}]+)/i.exec(face)?.[1]
    if (!range) return true
    return /(^|[\s,])U\+0+-0*FF\b|(^|[\s,])U\+100-/i.test(range)
  })
  return kept.length ? kept.join("\n") : css
}
