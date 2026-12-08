import { describe, expect, it } from "vitest"
import { buildSlides } from "./slides"
import { buildRecap, routeFor } from "./stats"
import { sampleExport } from "./sample"
import type { Activity, ExportData } from "./types"

function run(day: number, meters = 8000): Activity {
  return {
    id: `run-${day}`,
    sportId: "running",
    sportName: "Running",
    start: new Date(2024, 5, day, 7, 0),
    distanceMeters: meters,
    movingSeconds: 3000,
    elevationMeters: 20,
    calories: 500,
    maxHr: 170,
    avgHr: 145,
  }
}

describe("routeFor", () => {
  it("picks the next city past the miles and the city already passed", () => {
    const route = routeFor(400)
    expect(route).toMatchObject({
      city: "Raleigh",
      waypoint: "Richmond",
      passedDestination: false,
    })
  })
})

describe("buildRecap", () => {
  it("sums a year, ignores another year, and builds a streak", () => {
    const data: ExportData = {
      activities: [
        run(1),
        run(2),
        run(3),
        run(5),
        { ...run(1), id: "old", start: new Date(2020, 0, 1) },
      ],
      dailies: [
        {
          date: "2024-06-01",
          steps: 10000,
          distanceMeters: 8000,
          activeSeconds: 1800,
          calories: 300,
          restingHr: 50,
          vo2: 47,
        },
      ],
      sleeps: [
        {
          date: "2024-06-01",
          seconds: 8 * 3600,
          score: 70,
          bedMinutes: 23 * 60,
          wakeMinutes: 7 * 60,
        },
      ],
    }
    const recap = buildRecap(data)
    expect(recap?.year).toBe(2024)
    expect(recap?.running?.miles).toBeCloseTo((8000 * 4) / 1609.344, 2)
    expect(recap?.habits.streak).toBe(3)
    expect(recap?.steps?.count).toBe(10000)
    expect(recap?.heart?.estimatedBeats).toBeGreaterThan(1_000_000)
    const slides = buildSlides(recap!)
    const running = slides.find((slide) => slide.id === "running-distance")
    expect(running?.line).toContain("Philadelphia")
    expect(running?.title).toBe("19.9 miles")
    expect(running?.line).toContain("19.9")
    expect(running?.line).toContain("didn't get a tan")
    expect(slides.some((slide) => slide.id === "share")).toBe(true)
  })

  it("returns null when the export has nothing usable", () => {
    expect(buildRecap({ activities: [], dailies: [], sleeps: [] })).toBeNull()
  })

  it("builds a sample recap that is not a copy of one fixed story", () => {
    const recap = buildRecap(sampleExport())
    expect(recap?.year).toBe(2023)
    expect(recap?.persona).not.toBe("grinder")
    const slides = buildSlides(recap!)
    expect(slides.length).toBeGreaterThan(4)
    expect(new Set(slides.map((slide) => slide.line)).size).toBe(slides.length)
    const text = slides.map((slide) => slide.line).join(" ")
    expect(text).toContain("Your watch needs a nap.")
    expect(text).toContain("Your Roomba outworked you.")
    expect(text).toContain("Your Body Battery called in sick.")
    expect(text).toContain("Chick-fil-A thanks you for your service.")
  })
})
