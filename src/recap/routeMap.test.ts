import { describe, expect, it } from "vitest"
import {
  ANCHORS,
  CANADA_MILES,
  ROUTE,
  ROUTE_MILES,
  driveCamera,
  driveMs,
  endCamera,
  fullCamera,
  highwayStarts,
  locate,
  routeFor,
  zoomOutCamera,
} from "./routeMap"

const mileOf = (name: string) => ROUTE.find((town) => town.name === name)!.mi

describe("locate", () => {
  it("drives down I-95 from New York", () => {
    expect(locate(0).near).toBe("New York City")
    expect(locate(mileOf("Wilmington, DE") + 3)).toMatchObject({
      near: "Wilmington, DE",
      highway: "I-95",
      back: false,
    })
    expect(locate(mileOf("Washington, DC") - 10).near).toBe("Washington, DC")
    expect(locate(mileOf("Rocky Mount, NC") - 20).near).toBe("Rocky Mount, NC")
  })

  it("turns west at Jacksonville, north at San Diego, and ends the outbound leg at Anchorage", () => {
    expect(locate(mileOf("Lake Charles, LA") - 20)).toMatchObject({ near: "Lake Charles, LA", highway: "I-10" })
    expect(locate(mileOf("San Diego") + 45).highway).toBe("I-5")
    expect(locate(ROUTE_MILES)).toMatchObject({ near: "Anchorage", back: false })
  })

  it("heads back south the same way past Anchorage", () => {
    // Heading south, two thirds of the way from Vancouver down to Seattle.
    const miles = 2 * ROUTE_MILES - (mileOf("Seattle") + (mileOf("Vancouver") - mileOf("Seattle")) * 0.67)
    const place = locate(miles)
    expect(place.back).toBe(true)
    expect(place.along).toBeCloseTo(2 * ROUTE_MILES - miles, 6)
    expect(place.near).toBe("Vancouver")
    expect(place.next.name).toBe("Seattle")
    expect(place.returnLine.length).toBeGreaterThan(2)
  })

  it("passes the big cities on the way", () => {
    expect(locate(mileOf("Myrtle Beach")).near).toBe("Myrtle Beach")
    expect(locate(mileOf("San Francisco"))).toMatchObject({ near: "San Francisco", highway: "I-5" })
    // San Antonio sits close to halfway from Jacksonville to San Diego.
    expect(
      Math.abs(mileOf("San Antonio") - (mileOf("Jacksonville") + mileOf("San Diego")) / 2),
    ).toBeLessThan(100)
    expect(ANCHORS).toContain("San Antonio")
    expect(ANCHORS).not.toContain("Houston")
    // El Paso sits close to halfway from San Antonio to San Diego.
    expect(
      Math.abs(mileOf("El Paso") - (mileOf("San Antonio") + mileOf("San Diego")) / 2),
    ).toBeLessThan(100)
    expect(ANCHORS).toContain("Myrtle Beach")
    expect(ANCHORS).not.toContain("Raleigh")
  })

  it("marks the halfway and third points up the West Coast and into Alaska", () => {
    const mid = (mileOf("San Francisco") + mileOf("Seattle")) / 2
    expect(Math.abs(mileOf("Medford, OR") - mid)).toBeLessThan(50)
    const span = mileOf("Anchorage") - mileOf("Seattle")
    expect(Math.abs(mileOf("Dawson Creek, BC") - (mileOf("Seattle") + span / 3))).toBeLessThan(60)
    expect(Math.abs(mileOf("Whitehorse") - (mileOf("Seattle") + (2 * span) / 3))).toBeLessThan(60)
    for (const name of ["Medford, OR", "Dawson Creek, BC", "Whitehorse"]) expect(ANCHORS).toContain(name)
  })

  it("lists each highway with the mile it starts", () => {
    expect(highwayStarts().map((leg) => leg.name)).toEqual(["I-95", "I-10", "I-8", "I-5", "Alaska Hwy"])
    expect(highwayStarts()[1].mi).toBe(mileOf("Jacksonville"))
  })
})

describe("repeat trips", () => {
  it("keeps going back and forth between New York and Anchorage until the miles run out", () => {
    const T = ROUTE_MILES
    expect(locate(2 * T - 1)).toMatchObject({ back: true, leg: 2, lap: 0, near: "New York City" })
    expect(locate(2 * T + 1)).toMatchObject({ back: false, leg: 3, lap: 1, near: "New York City" })
    expect(locate(3 * T)).toMatchObject({ back: false, leg: 3, near: "Anchorage" })
    expect(locate(3 * T + 10)).toMatchObject({ back: true, leg: 4, lap: 1 })
    expect(locate(4 * T + mileOf("Jacksonville"))).toMatchObject({ leg: 5, back: false, near: "Jacksonville" })
    expect(locate(6 * T - mileOf("Jacksonville"))).toMatchObject({ leg: 6, back: true, near: "Jacksonville" })
  })

  it("counts every finished round trip in the slide's miles", () => {
    const T = ROUTE_MILES
    const miles = 4 * T + mileOf("Washington, DC") - 10
    expect(routeFor(miles)).toMatchObject({
      city: "Washington, DC",
      cityMiles: 4 * T + mileOf("Washington, DC"),
      passedDestination: false,
    })
    const south = 4 * T + 2 * T - mileOf("Seattle") + 5
    expect(routeFor(south)).toMatchObject({
      city: "Seattle",
      cityMiles: 4 * T + 2 * T - mileOf("Seattle"),
      passedDestination: true,
    })
  })
})

describe("routeFor", () => {
  it("names the same town the map stops near, for any distance", () => {
    for (let miles = 10; miles < 2 * ROUTE_MILES + 500; miles += 37) {
      expect(routeFor(miles)?.city).toBe(locate(miles).near)
    }
  })

  it("heads toward a town still ahead, naming the one behind", () => {
    expect(routeFor(mileOf("Washington, DC") - 10)).toEqual({
      city: "Washington, DC",
      cityMiles: mileOf("Washington, DC"),
      waypoint: "Baltimore",
      passedDestination: false,
    })
  })

  it("says past a town the miles ran beyond", () => {
    expect(routeFor(mileOf("Wilmington, DE") + 3)).toEqual({
      city: "Wilmington, DE",
      cityMiles: mileOf("Wilmington, DE"),
      waypoint: "Philadelphia",
      passedDestination: true,
    })
  })

  it("counts the drive back south after Anchorage", () => {
    const vancouver = ROUTE.find((town) => town.name === "Vancouver")!
    const miles = 2 * ROUTE_MILES - (mileOf("Seattle") + (mileOf("Vancouver") - mileOf("Seattle")) * 0.67)
    expect(routeFor(miles)).toEqual({
      city: "Vancouver",
      cityMiles: 2 * ROUTE_MILES - vancouver.mi,
      waypoint: "Cache Creek, BC",
      passedDestination: true,
    })
  })
})

describe("driveMs", () => {
  it("drives longer for longer years, up to a cap", () => {
    expect(driveMs(100)).toBeLessThan(driveMs(1000))
    expect(driveMs(1000)).toBeLessThan(driveMs(7000))
    expect(driveMs(7000)).toBeLessThan(driveMs(15000))
    expect(driveMs(100000)).toBe(9000)
  })
})

describe("camera", () => {
  const view = { width: 504, top: 180, bottom: 680 }
  const onScreen = (place: { x: number; y: number }, cam: { scale: number; tx: number; ty: number }) => {
    const x = place.x * cam.scale + cam.tx
    const y = place.y * cam.scale + cam.ty
    return x > 0 && x < 504 && y > view.top && y < view.bottom
  }

  it("starts close on New York", () => {
    const nyc = locate(0)
    const cam = driveCamera(nyc, view)
    expect(cam.scale).toBe(7)
    expect(nyc.x * cam.scale + cam.tx).toBeCloseTo(252, 5)
  })

  it("stays framed on the trail until the dot arrives, then zooms out to the whole trip", () => {
    const run = locate(452)
    const arrived = driveCamera(run, view)
    const whole = fullCamera(view)
    expect(arrived.scale).toBeGreaterThan(whole.scale * 2)
    expect(onScreen(ROUTE[0], arrived)).toBe(true)
    expect(onScreen(run, arrived)).toBe(true)
    const end = zoomOutCamera(arrived, whole, 1, run)
    expect(end.scale).toBeCloseTo(whole.scale, 6)
    for (const name of ["New York City", "Jacksonville", "San Diego", "Anchorage"]) {
      expect(onScreen(ROUTE.find((item) => item.name === name)!, end)).toBe(true)
    }
  })

  it("keeps the whole trail and the dot on screen while driving and zooming out", () => {
    for (const miles of [124, 1699, 9000]) {
      for (let step = 0; step <= 20; step++) {
        const place = locate((miles * step) / 20)
        const cam = driveCamera(place, view)
        expect(onScreen(place, cam)).toBe(true)
        expect(onScreen(ROUTE[0], cam)).toBe(true)
      }
      const place = locate(miles)
      const from = driveCamera(place, view)
      for (let step = 0; step <= 10; step++) {
        expect(onScreen(place, zoomOutCamera(from, fullCamera(view), step / 10, place))).toBe(true)
      }
    }
  })
})

describe("endCamera", () => {
  const view = { width: 504, top: 229, bottom: 719 }
  const lower48 = () => endCamera(1000, view)
  const offBy = (point: { x: number; y: number }, cam: { scale: number; tx: number; ty: number }) => {
    const x = point.x * cam.scale + cam.tx
    const y = point.y * cam.scale + cam.ty
    return {
      left: Math.max(0, -x),
      right: Math.max(0, x - view.width),
      above: Math.max(0, view.top - y),
      below: Math.max(0, y - view.bottom),
    }
  }

  it("puts the Canadian border between Seattle and Vancouver", () => {
    expect(CANADA_MILES).toBeGreaterThan(mileOf("Seattle"))
    expect(CANADA_MILES).toBeLessThan(mileOf("Vancouver"))
  })

  it("stays on the lower 48 short of Canada and shows the whole trip once the miles reach it", () => {
    const whole = fullCamera(view)
    for (const miles of [1000, 4700]) expect(endCamera(miles, view).scale).toBeGreaterThan(whole.scale)
    for (const miles of [CANADA_MILES + 1, 6000, 20000]) expect(endCamera(miles, view)).toEqual(whole)
  })

  it("fits every town up to Seattle on the lower-48 map", () => {
    const cam = lower48()
    const seattle = ROUTE.findIndex((town) => town.name === "Seattle")
    for (const town of ROUTE.slice(0, seattle + 1)) {
      expect({ town: town.name, ...offBy(town, cam) }).toEqual({
        town: town.name,
        left: 0,
        right: 0,
        above: 0,
        below: 0,
      })
    }
  })

  it("keeps the dot's end spot on the lower-48 map", () => {
    const cam = lower48()
    for (const miles of [100, 2000, 4700]) {
      expect({ miles, ...offBy(locate(miles), cam) }).toEqual({ miles, left: 0, right: 0, above: 0, below: 0 })
    }
  })
})
