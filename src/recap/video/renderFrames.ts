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
    await document.fonts.ready
    await nextFrame()
    await nextFrame()
    const phone = host.querySelector<HTMLElement>(".rs-phone")
    if (!phone) return
    if (!fontCss) fontCss = getFontEmbedCSS(phone).catch(() => "")
    const fontEmbedCSS = await fontCss
    const pixelRatio = Math.max(
      1,
      ctx.canvas.width / FRAME_W,
      ctx.canvas.height / FRAME_H,
    )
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
