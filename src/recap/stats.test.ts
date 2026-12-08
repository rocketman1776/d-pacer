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
    expect(recap?.heart?.estimatedBeats).toBe(Math.round(50 * 60 * 24 * 366))
    expect(recap?.heart?.rateIsResting).toBe(true)
    const slides = buildSlides(recap!)
    const running = slides.find((slide) => slide.id === "running-distance")
    expect(running?.line).toContain("Philadelphia")
    expect(running?.title).toBe("19.9 miles")
    expect(running?.line).toContain("19.9")
    expect(slides.some((slide) => slide.id === "share")).toBe(true)
  })

  it("returns null when the export has nothing usable", () => {
    expect(buildRecap({ activities: [], dailies: [], sleeps: [] })).toBeNull()
  })

  it("builds the 2026 sample with five sports and a resting heart range", () => {
    const recap = buildRecap(sampleExport())
    expect(recap?.year).toBe(2026)
    expect(recap?.top.map((sport) => sport.name)).toEqual([
      "Cycling",
      "Running",
      "Strength",
      "Walking",
      "Yoga",
    ])
    const slides = buildSlides(recap!)
    const intro = slides.find((slide) => slide.id === "intro")
    expect(intro?.view.kind === "intro" && intro.view.year).toBe(2026)
    expect(intro?.view.kind === "intro" && intro.view.sports).toHaveLength(5)
    const habits = slides.find((slide) => slide.id === "habits")
    expect(habits?.view).toMatchObject({
      kind: "habits",
      streak: "47",
      range: "Aug 3 – Sep 18, no days off",
    })
    expect(habits?.line).toBe("Most of your workouts start after 8 PM. Vampire mode activated.")
    const heart = slides.find((slide) => slide.id === "heart")
    const resting = heart?.view.kind === "heart" ? heart.view.rows.find((row) => row.label === "Resting HR") : null
    expect(resting?.value).toBe("54 → 52 bpm")
    const steps = slides.find((slide) => slide.id === "steps")
    expect(steps?.line).toBe("2,380 miles to Medellín. You did 2,460. Still no tan.")
    expect(steps?.view).toMatchObject({
      kind: "steps",
      miles: "2,460",
      city: "Medellín",
      foodCount: "121",
      buildings: "32",
    })
    expect(steps?.view.kind === "steps" && steps.view.foodLine).toBe(
      "121 pizzas burned. You ate 150. We did the math.",
    )
    expect(slides.length).toBeGreaterThan(4)
    expect(new Set(slides.map((slide) => slide.line)).size).toBe(slides.length)
    for (const slide of slides) {
      if (slide.id !== "steps") expect(slide.line).not.toMatch(/still no tan|we did the math/i)
      if (slide.view.kind === "persona") expect(slide.view.ring).not.toBe(slide.line)
      if (slide.view.kind === "sport") {
        expect(slide.view.foodLine ?? "").not.toMatch(/still no tan|we did the math/i)
      }
    }
  })

  it("skips a lifting total when no set has a weight", () => {
    const recap = buildRecap({
      activities: [
        {
          id: "lift-1",
          sportId: "strength",
          sportName: "Strength",
          start: new Date(2024, 3, 4, 18, 0),
          distanceMeters: 0,
          movingSeconds: 3600,
          elevationMeters: 0,
          calories: 200,
          maxHr: null,
          avgHr: null,
        },
      ],
      dailies: [],
      sleeps: [],
    })
    const lifting = buildSlides(recap!).find((slide) => slide.id === "lifting")
    expect(lifting?.line.toLowerCase()).not.toContain("elephant")
    expect(lifting?.view).toMatchObject({ kind: "lifting", elephants: null, pounds: null })
  })

  it("uses fit weight for an activity and leaves the summary weight out", () => {
    const recap = buildRecap({
      activities: [
        {
          id: "42",
          sportId: "strength",
          sportName: "Strength",
          start: new Date(2024, 5, 2, 18, 0),
          distanceMeters: 0,
          movingSeconds: 3600,
          elevationMeters: 0,
          calories: 200,
          maxHr: null,
          avgHr: null,
          liftedPounds: 9000,
        },
      ],
      dailies: [],
      sleeps: [],
      strengthSets: [
        { at: new Date(2024, 5, 2, 18, 5), pounds: 440.92452436, activityId: "42" },
      ],
    })
    expect(recap?.strength?.liftedPounds).toBeCloseTo(440.92452436, 4)
    const lifting = buildSlides(recap!).find((slide) => slide.id === "lifting")
    expect(lifting?.view).toMatchObject({ kind: "lifting" })
    if (lifting?.view.kind === "lifting") expect(lifting.view.elephants).toBeNull()
  })

  it("turns floors climbed in meters into feet", () => {
    const recap = buildRecap({
      activities: [],
      dailies: [
        {
          date: "2024-06-01",
          steps: 4000,
          distanceMeters: 3000,
          activeSeconds: 600,
          calories: 100,
          restingHr: null,
          vo2: null,
          floorsMeters: 30.48,
        },
        {
          date: "2024-06-02",
          steps: 2000,
          distanceMeters: 1500,
          activeSeconds: 300,
          calories: 40,
          restingHr: null,
          vo2: null,
        },
      ],
      sleeps: [],
    })
    expect(recap?.steps?.elevationFeet).toBeCloseTo(100, 4)
  })
})
