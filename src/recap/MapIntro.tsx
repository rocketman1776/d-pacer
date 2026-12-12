import { useEffect, useMemo, useState } from "react"
import {
  ANCHORS,
  driveCamera,
  endCamera,
  highwayStarts,
  locate,
  pathData,
  driveMs,
  ROUTE,
  routeFor,
  zoomOutCamera,
  type RouteMapData,
} from "./routeMap"

const WIDTH = 504
const HEIGHT = 896
/** The band of the phone the map frames, between the odometer and the highway sign. */
const VIEW = { width: WIDTH, top: 229, bottom: 719 }
/** The pull-back starts only once the dot has arrived. */
export const ZOOM_MS = 1500

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function formatMiles(value: number): string {
  return Math.round(value).toLocaleString("en-US")
}

/**
 * Before a distance slide: a road trip from New York down I-95, across to San Diego,
 * and up to Anchorage (then back) for the slide's miles. The camera keeps the trail framed
 * while the dot drives, then pulls back once it arrives (to the lower 48, or the whole map once the miles reach Canada) and stays there
 * until the person taps on to the slide. It ends at the same town the slide names.
 */
export default function MapIntro({
  data,
  miles,
  kicker,
  timeMs,
}: {
  data: RouteMapData
  miles: number
  kicker: string
  /** When set, the map is frozen at this many ms into the ride and nothing animates (for video frames). */
  timeMs?: number
}) {
  const [liveProgress, setProgress] = useState(0)
  const [liveZoom, setZoom] = useState(0)
  const fixed = timeMs !== undefined

  useEffect(() => {
    if (fixed) return
    const DRIVE_MS = driveMs(miles)
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const elapsed = now - start
      setProgress(easeInOut(Math.min(1, elapsed / DRIVE_MS)))
      const z = Math.min(1, Math.max(0, (elapsed - DRIVE_MS) / ZOOM_MS))
      setZoom(z)
      if (z < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [miles, fixed])

  const driveTime = driveMs(miles)
  const progress = fixed
    ? easeInOut(Math.min(1, Math.max(0, timeMs) / driveTime))
    : liveProgress
  const zoom = fixed
    ? Math.min(1, Math.max(0, (timeMs - driveTime) / ZOOM_MS))
    : liveZoom

  const legs = useMemo(() => highwayStarts(), [])
  const routeLine = useMemo(() => pathData(ROUTE.map((stop) => [stop.x, stop.y])), [])
  /** The town the slide names next, so the map and the slide agree. */
  const endTown = useMemo(() => routeFor(miles)?.city ?? "New York City", [miles])
  const finished = progress >= 1
  const settled = zoom >= 1
  const place = locate(Math.max(0.01, miles * progress))
  const driving = driveCamera(place, VIEW)
  const cam = zoom > 0 ? zoomOutCamera(driving, endCamera(miles, VIEW), zoom, place) : driving
  const s = cam.scale
  const screen = (x: number, y: number) => ({ left: x * s + cam.tx, top: y * s + cam.ty })

  const labels = new Set(["New York City"])
  if (s > 1.2) labels.add(place.passed.name)
  if (finished) labels.add(endTown)
  for (const name of ANCHORS) {
    const stop = ROUTE.find((item) => item.name === name)
    if (stop && (place.lap > 0 || place.back || place.along >= stop.mi)) labels.add(name)
  }
  const cities = ROUTE.filter(
    (stop, index, all) =>
      labels.has(stop.name) && all.findIndex((item) => item.name === stop.name) === index,
  )
  const dot = screen(place.x, place.y)

  const direction = place.back ? "SOUTHBOUND · NEXT" : "NEXT EXIT"
  // Past the first round trip, the sign says which drive this is.
  const signTag = finished
    ? "PULLED OFF NEAR"
    : place.leg > 2
      ? `TRIP ${place.leg} · ${direction}`
      : direction
  const signCity = finished ? endTown : place.next.name
  const signMiles = finished
    ? `${formatMiles(miles)} MI`
    : `${Math.max(1, Math.round(place.milesToNext))} MI`

  return (
    <div
      className="rs-map"
      role="img"
      aria-label={`Map: ${formatMiles(miles)} miles from New York City, ending near ${endTown}.`}
    >
      <svg
        className="rs-map-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width={WIDTH}
        height={HEIGHT}
        aria-hidden="true"
      >
        <g transform={`translate(${cam.tx.toFixed(1)} ${cam.ty.toFixed(1)}) scale(${s.toFixed(4)})`}>
          <path className="rs-map-land" d={data.land} strokeWidth={1 / s} />
          <path className="rs-map-states" d={data.states} strokeWidth={0.7 / s} />
          <path
            className="rs-map-border"
            d={data.borders}
            strokeWidth={1.3 / s}
            strokeDasharray={`${4 / s} ${4 / s}`}
          />
          <path
            className="rs-map-ahead"
            d={routeLine}
            strokeWidth={2.5 / s}
            strokeDasharray={`${4 / s} ${4 / s}`}
          />
          <path className="rs-map-trail" d={pathData(place.out)} strokeWidth={5 / s} />
          {place.returnLine.length > 1 ? (
            <path
              className="rs-map-trail"
              d={pathData(place.returnLine)}
              strokeWidth={5 / s}
              strokeDasharray={`${10 / s} ${7 / s}`}
            />
          ) : null}
        </g>
      </svg>
      {cities.map((stop) => {
        const at = screen(stop.x, stop.y)
        const left =
          stop.name === "New York City" || stop.name === "Jacksonville" || at.left > 380
        return (
          <div key={stop.name} className="rs-map-city" style={at}>
            <span className={left ? "is-left" : ""}>{stop.name}</span>
          </div>
        )
      })}
      <div className="rs-map-dot" style={dot} />

      <p className="rs-map-kicker">{kicker}</p>
      <div className="rs-map-sign">
        <div>
          <span className="rs-map-shield">{place.highway}</span>
          <span className="rs-map-sign-text">
            <small>{signTag}</small>
            <strong>{signCity}</strong>
          </span>
          <strong className="rs-map-sign-miles">{signMiles}</strong>
        </div>
      </div>
      <div className="rs-map-odo">
        <p>
          <strong>{formatMiles(miles * progress)}</strong>
          <span>{Math.round(miles * progress) === 1 ? "MILE" : "MILES"}</span>
        </p>
        <ul>
          {legs.map((leg) => (
            <li key={leg.name} className={place.back || place.along >= leg.mi ? "is-on" : ""}>
              {leg.name}
            </li>
          ))}
        </ul>
      </div>
      {settled ? <p className="rs-map-next">Tap for the numbers</p> : null}
    </div>
  )
}
