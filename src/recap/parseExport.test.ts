import { describe, expect, it } from "vitest"
import { zipSync, strToU8 } from "fflate"
import { ingestJson } from "./parseExport"
import { jsonFilesFromZip } from "./readZip"
import { emptyExport } from "./types"

const activities = JSON.stringify([
  {
    activityId: 9,
    activityName: "Easy",
    activityType: { typeKey: "running" },
    startTimeLocal: "2024-06-01 07:00:00",
    distance: 10000,
    movingDuration: 3600,
    elevationGain: 40,
    calories: 600,
    averageHR: 150,
    maxHR: 172,
  },
  {
    activityId: 9,
    activityType: { typeKey: "running" },
    startTimeLocal: "2024-06-01 07:00:00",
    distance: 10000,
    duration: 3600,
  },
])

const sleep = JSON.stringify({
  sleepData: [
    {
      calendarDate: "2024-06-01",
      deepSleepSeconds: 4000,
      lightSleepSeconds: 10000,
      remSleepSeconds: 5000,
      sleepScores: { overall: { value: 81 } },
      sleepStartTimestampLocal: "2024-05-31 23:10:00",
      sleepEndTimestampLocal: "2024-06-01 06:20:00",
    },
  ],
})

const dailies = JSON.stringify([
  {
    calendarDate: "2024-06-01",
    totalSteps: 12000,
    totalDistance: 9000,
    activeKilocalories: 400,
    restingHeartRate: 51,
    vo2Max: 48,
  },
])

describe("ingestJson", () => {
  it("reads Garmin activity, sleep, and daily shapes and drops duplicate activities", () => {
    const data = emptyExport()
    ingestJson(activities, data)
    ingestJson(sleep, data)
    ingestJson(dailies, data)
    expect(data.activities).toHaveLength(1)
    expect(data.activities[0].sportId).toBe("running")
    expect(data.activities[0].distanceMeters).toBe(10000)
    expect(data.activities[0].avgHr).toBe(150)
    expect(data.sleeps[0].seconds).toBe(19000)
    expect(data.sleeps[0].score).toBe(81)
    expect(data.dailies[0].steps).toBe(12000)
    expect(data.dailies[0].restingHr).toBe(51)
  })
})

describe("jsonFilesFromZip", () => {
  it("keeps json and skips fit files", async () => {
    const zipped = zipSync({
      "DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json":
        strToU8(activities),
      "DI_CONNECT/DI-Connect-Wellness/monitor.fit": strToU8("not a workout"),
    })
    const file = new File([zipped], "export.zip", { type: "application/zip" })
    const json = await jsonFilesFromZip(file)
    expect(json.map((entry) => entry.name)).toEqual([
      "DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json",
    ])
    const data = emptyExport()
    for (const entry of json) ingestJson(entry.text, data)
    expect(data.activities).toHaveLength(1)
  })
})
