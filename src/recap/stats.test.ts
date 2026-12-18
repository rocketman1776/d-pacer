import { describe, expect, it } from "vitest"
import { buildSlides } from "./slides"
import { buildRecap, streakMonthName } from "./stats"
import { sampleExport, sampleRecap } from "./sample"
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
    expect(recap?.heart?.rateFromDailies).toBe(true)
    const slides = buildSlides(recap!)
    const running = slides.find((slide) => slide.id === "running-distance")
    expect(running?.line).toContain("Newark, NJ")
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
    const heart = slides.find((slide) => slide.id === "heart")
    const rows = heart?.view.kind === "heart" ? heart.view.rows : []
    expect(rows.find((row) => row.label === "Resting HR")?.value).toBe("54 → 52 bpm")
    expect(rows.find((row) => row.label === "Max heart rate")?.value).toBe("176 → 194 bpm")
    const steps = slides.find((slide) => slide.id === "steps")
    expect(steps?.view).toMatchObject({
      kind: "steps",
      miles: "2,460",
      city: "Fort Stockton, TX",
      foodCount: "121",
      buildings: "32",
    })
    // A real export gets the rotating roasts, so no closer repeats across slides.
    expect(new Set(slides.map((slide) => slide.line)).size).toBe(slides.length)
    for (const slide of slides) {
      expect(slide.line).not.toMatch(/still no tan|we did the math/i)
      if (slide.view.kind === "persona") expect(slide.view.ring).not.toBe(slide.line)
      if (slide.view.kind === "sport") {
        expect(slide.view.foodLine ?? "").not.toMatch(/still no tan|we did the math/i)
      }
    }
  })

  it("gives the sample deck the designed copy, word for word", () => {
    const slides = buildSlides(sampleRecap()!, { sample: true })
    const line = (id: string) => slides.find((slide) => slide.id === id)?.line
    const food = (id: string) => {
      const view = slides.find((slide) => slide.id === id)?.view
      return view && (view.kind === "sport" || view.kind === "steps") ? view.foodLine : null
    }
    expect(line("intro")).toBe("Total: 457 hrs (19.0 days). Okay, show-off.")
    expect(line("running-distance")).toBe("1,284 miles toward Pensacola. Past Tallahassee. Still no tan.")
    expect(food("running-distance")).toBe("45 pizzas burned. You ate 50. We did the math.")
    expect(line("walking-distance")).toBe("312 miles, past Fredericksburg, VA. Your shoes filed a complaint.")
    expect(food("walking-distance")).toBe("200 cans burned. You drank 300. We did the math.")
    expect(line("cycling-distance")).toBe("2,846 miles, past Las Cruces. Still no tan.")
    expect(food("cycling-distance")).toBe("413 slices burned. You ate 500. We did the math.")
    expect(line("lifting")).toBe("The elephants are not intimidated. Yet.")
    expect(line("steps")).toBe("2,442 miles to Fort Stockton, TX. You did 2,460. Still no tan.")
    expect(food("steps")).toBe("121 pizzas burned. You ate 150. We did the math.")
    expect(line("habits")).toBe("Most of your workouts start after 8 PM. Vampire mode activated.")
    expect(line("sleep")).toBe("86 days with your eyes shut. The year went on without you.")
    expect(line("heart")).toBe("Your heart showed up every single day. 36.8 million times.")
    expect(line("persona")).toBe("Rest days are a myth to you.")
    const sleep = slides.find((slide) => slide.id === "sleep")?.view
    expect(sleep?.kind === "sleep" && sleep.hours).toBe("2,056")
    const share = slides.find((slide) => slide.id === "share")?.view
    expect(share?.kind === "share" && share.tiles.map((tile) => tile.value)).toEqual([
      "1,284 mi",
      "3,599,694",
      "47 days",
      "2,056 hrs",
    ])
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

describe("habits slide", () => {
  const habitsAt = (hour: number) => {
    const recap = buildRecap({
      activities: [1, 2, 3, 4].map((day) => ({ ...run(day), start: new Date(2024, 0, day, hour, 0) })),
      dailies: [],
      sleeps: [],
    })
    return buildSlides(recap!).find((slide) => slide.id === "habits")
  }

  it("gives a real upload the preview's three stickers and a start-time line at any hour", () => {
    const cases: [number, string, string][] = [
      [6, "Dawn patrol", "6 AM"],
      [10, "Early bird", "10 AM"],
      [14, "Afternoon", "2 PM"],
      [17, "After work", "5 PM"],
      [21, "Night owl", "9 PM"],
      [2, "Night owl", "2 AM"],
    ]
    for (const [hour, sticker, start] of cases) {
      const habits = habitsAt(hour)
      expect(habits?.view).toMatchObject({
        kind: "habits",
        stickers: [sticker, "Peaked in January", "4-day streak"],
      })
      expect(habits?.line).toContain(start)
      expect(habits?.line.length).toBeLessThanOrEqual(66)
    }
  })

  it("keeps the sample's stickers word for word", () => {
    const habits = buildSlides(sampleRecap()!, { sample: true }).find((slide) => slide.id === "habits")
    expect(habits?.view.kind === "habits" && habits.view.stickers).toEqual([
      "Night owl",
      expect.stringMatching(/^Peaked in /),
      "47-day streak",
    ])
  })
})

describe("streakMonthName", () => {
  it("picks the month holding most of the streak", () => {
    expect(streakMonthName("2026-03-28", "2026-04-20")).toBe("April")
    expect(streakMonthName("2026-01-25", "2026-02-02")).toBe("January")
  })

  it("lets the earlier month win a tie and handles a single day or no streak", () => {
    expect(streakMonthName("2026-05-29", "2026-06-03")).toBe("May")
    expect(streakMonthName("2026-07-04", "2026-07-04")).toBe("July")
    expect(streakMonthName("", "")).toBe("")
  })

  it("counts days across a year end", () => {
    expect(streakMonthName("2026-12-20", "2027-01-05")).toBe("December")
  })
})
