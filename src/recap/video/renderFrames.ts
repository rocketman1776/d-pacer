import { createElement } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { getFontEmbedCSS, toCanvas } from "html-to-image"
import MapIntro, { ZOOM_MS } from "../MapIntro"
import SlideView from "../SlideView"
import { driveMs, type RouteMapData } from "../routeMap"
import type { Slide } from "../slides"

export const FRAME_W = 504
export const FRAME_H = 896

/** How long the map ride plays for a slide's miles, in ms: the drive plus the pull-back, no hold. */
export function mapDurationMs(miles: number): number {
  return driveMs(miles) + ZOOM_MS
}

export type SlideRenderer = {
  draw(slideIndex: number, ctx: CanvasRenderingContext2D, opts?: { mapMs?: number }): Promise<void>
  dispose(): void
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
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
    flushSync(() => root.render(tree))
    const key = `${slideIndex}:${showMap}`
    if (key !== mounted) {
      await document.fonts.ready
      await nextFrame()
      await nextFrame()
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
    pinSvgPaint(phone)
    const shot = await toCanvas(phone, {
      width: FRAME_W,
      height: FRAME_H,
      pixelRatio,
      fontEmbedCSS,
      style: { transform: "none" },
    })
    ctx.drawImage(shot, 0, 0, ctx.canvas.width, ctx.canvas.height)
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
      background = await toCanvas(phone, {
        ...shotOptions,
        style: { transform: "none" },
        filter: (node) => !(node instanceof Element && node.classList.contains("rs-map")),
      })
      backgrounds.set(slideIndex, background)
    }

    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, width, height)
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

    const labels = await toCanvas(phone, {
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
      root.unmount()
      host.remove()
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
