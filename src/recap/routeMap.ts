/**
 * The road trip behind the distance slides: NYC to Anchorage by interstate, then back the same
 * way, and out again, as many times as the miles last. The slides and the map intro both place a year's miles on it, so they name the same town.
 */
import road from "./roadRoute.json"

/** A town on the route: its highway in, its road mile from New York, and its spot on the map. */
export type RouteTown = { name: string; hw: string; mi: number; x: number; y: number }

/** Map shapes for the intro, loaded on their own because they are large. */
export type RouteMapData = {
  land: string
  borders: string
  states: string
}

export const ROUTE: RouteTown[] = road.route
export const ROUTE_MILES: number = road.total

export type Point = [number, number]

export type RoutePlace = {
  x: number
  y: number
  /** Miles from New York along the route, folded back after Anchorage. */
  along: number
  /** True once the trip has turned around at Anchorage. */
  back: boolean
  /** Which one-way drive this is: 1 out to Anchorage, 2 back to New York, 3 out again, and so on. */
  leg: number
  /** Round trips already finished, New York to Anchorage and back. */
  lap: number
  highway: string
  /** The route town closest to where the miles ran out. */
  near: string
  /** The last town passed, and the next one ahead in the direction of travel. */
  passed: RouteTown
  next: RouteTown
  milesToNext: number
  /** The line driven outbound, and the line driven back south after Anchorage. */
  out: Point[]
  returnLine: Point[]
}

/** Big cities labeled on the map once the trip reaches them. */
export const ANCHORS = [
  "New York City",
  "Richmond, VA",
  "Myrtle Beach",
  "Jacksonville",
  "San Antonio",
  "El Paso",
  "San Diego",
  "San Francisco",
  "Medford, OR",
  "Seattle",
  "Dawson Creek, BC",
  "Whitehorse",
  "Anchorage",
]

/** Where each highway starts, in route miles. */
export function highwayStarts(): { name: string; mi: number }[] {
  const starts: { name: string; mi: number }[] = []
  for (let i = 1; i < ROUTE.length; i++) {
    const stop = ROUTE[i]
    if (!starts.length || starts[starts.length - 1].name !== stop.hw)
      starts.push({ name: stop.hw, mi: ROUTE[i - 1].mi })
  }
  return starts
}

export function locate(miles: number): RoutePlace {
  const route = ROUTE
  const total = ROUTE_MILES
  const lap = Math.floor(Math.max(0, miles) / (2 * total))
  const inLap = Math.max(0, miles) - lap * 2 * total
  const back = inLap > total
  const along = back ? 2 * total - inLap : inLap
  let i = 0
  while (i < route.length - 2 && route[i + 1].mi <= along) i++
  const a = route[i]
  const b = route[i + 1]
  const f = b.mi === a.mi ? 0 : Math.min(1, Math.max(0, (along - a.mi) / (b.mi - a.mi)))
  const x = a.x + (b.x - a.x) * f
  const y = a.y + (b.y - a.y) * f
  const turned = back || lap > 0
  const out: Point[] = []
  const last = turned ? route.length - 1 : i
  for (let k = 0; k <= last; k++) out.push([route[k].x, route[k].y])
  if (!turned) out.push([x, y])
  const backLine: Point[] = []
  if (back) {
    for (let k = route.length - 1; k > i; k--) backLine.push([route[k].x, route[k].y])
    backLine.push([x, y])
  }
  const next = back ? a : b
  return {
    x,
    y,
    along,
    back,
    leg: 2 * lap + (back ? 2 : 1),
    lap,
    highway: b.hw,
    near: (f < 0.5 ? a : b).name,
    passed: back ? b : a,
    next,
    milesToNext: Math.abs(next.mi - along),
    out,
    returnLine: backLine,
  }
}

/** What a distance slide says about where the miles ended, in the old stats shape. */
export type RouteStop = {
  /** The town the map stops near. */
  city: string
  /** Road miles from New York to that town, as driven. */
  cityMiles: number
  /** The town before it, when there is one worth naming. */
  waypoint: string | null
  /** True when the miles ran past the town rather than short of it. */
  passedDestination: boolean
}

/**
 * Names the town the map intro stops near. Short of it, the slide is heading "toward" it with
 * the last town behind; past it, the slide says so, with the town before it as the waypoint.
 */
export function routeFor(miles: number): RouteStop | null {
  if (!(miles > 0)) return null
  const place = locate(miles)
  // Miles driven to reach a town: every finished round trip counts, and on the way back south
  // the drive to Anchorage counts too.
  const driven = (town: RouteTown) =>
    place.lap * 2 * ROUTE_MILES + (place.back ? 2 * ROUTE_MILES - town.mi : town.mi)
  const index = ROUTE.indexOf(place.passed)
  const step = place.back ? 1 : -1
  const before = ROUTE[index + step]
  const ahead = place.near === place.next.name || (!place.back && index === 0)
  if (ahead) {
    return {
      city: place.next.name,
      cityMiles: driven(place.next),
      waypoint: place.back || index > 0 ? place.passed.name : null,
      passedDestination: false,
    }
  }
  return {
    city: place.passed.name,
    cityMiles: driven(place.passed),
    waypoint: before && (place.back || index > 1) ? before.name : null,
    passedDestination: true,
  }
}

/**
 * How long the dot drives: a few seconds for a short year, longer for a big one, so the long
 * trips stay readable. About 2.6s at 100 miles, 3.6s at 1,000, 6s at 7,000, 9s at the cap.
 */
export function driveMs(miles: number): number {
  return Math.min(9000, 2200 + 1400 * Math.sqrt(Math.max(0, miles) / 1000))
}

export function pathData(points: Point[]): string {
  if (points.length < 2) return ""
  return "M" + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L")
}

/** The whole trip with even margins around the route, from the route build. */
const FULL = road.frame
const START_ZOOM = 7

type View = { width: number; top: number; bottom: number }
export type Camera = { scale: number; tx: number; ty: number }

/** Room kept between the trail and the edge of the map band, in screen pixels. */
const MARGIN = 56

/**
 * Camera while driving: frames everything driven so far, capped at the starting zoom. It pulls
 * back only as far as the trail needs, so a short trip stays close in until it arrives.
 */
export function driveCamera(place: RoutePlace, view: View): Camera {
  let x0 = place.x
  let y0 = place.y
  let x1 = place.x
  let y1 = place.y
  for (const [x, y] of [...place.out, ...place.returnLine]) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  const height = view.bottom - view.top
  const scale = Math.min(
    START_ZOOM,
    (view.width - 2 * MARGIN) / Math.max(1e-6, x1 - x0),
    (height - 2 * MARGIN) / Math.max(1e-6, y1 - y0),
  )
  return centered(scale, (x0 + x1) / 2, (y0 + y1) / 2, view)
}

type Frame = { x0: number; y0: number; x1: number; y1: number }

/** The lower 48, coast to coast and border to border, in map units. */
const LOWER_48: Frame = { x0: 150, y0: 378, x1: 900, y1: 866 }

/** The map's Canadian border line, crossed on the drive north from Seattle. */
const BORDER_Y = 386

/** Road miles from New York to the Canadian border. */
export const CANADA_MILES = (() => {
  for (let i = 1; i < ROUTE.length; i++) {
    const a = ROUTE[i - 1]
    const b = ROUTE[i]
    if (a.y >= BORDER_Y && b.y < BORDER_Y) return a.mi + ((a.y - BORDER_Y) / (a.y - b.y)) * (b.mi - a.mi)
  }
  return ROUTE_MILES
})()

function frameCamera(frame: Frame, view: View): Camera {
  const height = view.bottom - view.top
  const scale = Math.min(view.width / (frame.x1 - frame.x0), height / (frame.y1 - frame.y0))
  return centered(scale, (frame.x0 + frame.x1) / 2, (frame.y0 + frame.y1) / 2, view)
}

/** The whole trip on screen. */
export function fullCamera(view: View): Camera {
  return frameCamera(FULL, view)
}

/** Where the map settles once the dot arrives: the lower 48, unless the miles reach Canada. */
export function endCamera(miles: number, view: View): Camera {
  return miles >= CANADA_MILES ? fullCamera(view) : frameCamera(LOWER_48, view)
}

/**
 * After the dot arrives, zoom t (0–1) eases from the trail's framing out to the whole map.
 * The zoom is anchored on the dot: its screen spot slides straight to where it sits on the
 * full map while the scale changes on a log curve, so it never leaves the screen.
 */
export function zoomOutCamera(
  from: Camera,
  to: Camera,
  t: number,
  dot: { x: number; y: number },
): Camera {
  const clamped = Math.min(1, Math.max(0, t))
  const z = clamped * clamped * (3 - 2 * clamped)
  const scale = Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * z)
  const ax = dot.x * from.scale + from.tx
  const ay = dot.y * from.scale + from.ty
  const bx = dot.x * to.scale + to.tx
  const by = dot.y * to.scale + to.ty
  const sx = ax + (bx - ax) * z
  const sy = ay + (by - ay) * z
  if (z >= 1) return to
  return { scale, tx: sx - dot.x * scale, ty: sy - dot.y * scale }
}

function centered(scale: number, cx: number, cy: number, view: View): Camera {
  const height = view.bottom - view.top
  return { scale, tx: view.width / 2 - cx * scale, ty: view.top + height / 2 - cy * scale }
}
