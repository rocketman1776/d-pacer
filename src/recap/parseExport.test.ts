import { describe, expect, it } from "vitest"
import { Zip, ZipDeflate, zipSync, strToU8 } from "fflate"
import { ingestJson } from "./parseExport"
import { exportFiles, jsonFilesFrom, jsonFilesFromZip } from "./readZip"
import { localSleeps } from "./stats"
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

  it("sums set weight times reps and skips a set that has no weight", () => {
    const data = emptyExport()
    ingestJson(
      JSON.stringify([
        {
          activityId: 42,
          activityType: { typeKey: "strength_training" },
          startTimeLocal: "2024-06-02 18:00:00",
          duration: 3600,
          summarizedExerciseSets: [
            { maxWeight: 20000, reps: 10 },
            { reps: 12 },
            { maxWeight: 20, reps: 5 },
          ],
        },
      ]),
      data,
    )
    const grams = (20000 / 1000) * 2.2046226218 * 10
    const kilos = 20 * 2.2046226218 * 5
    expect(data.activities[0].liftedPounds).toBeCloseTo(grams + kilos, 4)
  })

  it("keeps floors climbed in meters on the daily row", () => {
    const data = emptyExport()
    ingestJson(
      JSON.stringify([{ calendarDate: "2024-06-01", totalSteps: 1000, floorsAscendedInMeters: 12.5 }]),
      data,
    )
    expect(data.dailies[0].floorsMeters).toBe(12.5)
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

describe("Garmin account export shapes", () => {
  it("converts the export's ms, cm, and kJ, and reads startTimeLocal as the local wall clock", () => {
    const data = emptyExport()
    const localMillis = Date.UTC(2026, 11, 5, 18, 32, 40)
    ingestJson(
      JSON.stringify([
        {
          summarizedActivitiesExport: [
            {
              activityId: 25302290087,
              activityType: "running",
              startTimeGmt: localMillis + 5 * 3600_000,
              startTimeLocal: localMillis,
              duration: 2428819.09,
              movingDuration: 2427484.97,
              distance: 536933,
              elevationGain: 600,
              calories: 1638.3,
              summarizedExerciseSets: [],
            },
            {
              activityId: 7,
              activityType: "strength_training",
              startTimeLocal: localMillis,
              duration: 3_600_000,
              summarizedExerciseSets: [
                { category: "BENCH_PRESS", reps: 32, sets: 4, maxWeight: 15875, volume: 508000 },
              ],
            },
          ],
        },
      ]),
      data,
    )
    const run = data.activities.find((activity) => activity.sportId === "running")!
    expect(run.distanceMeters).toBeCloseTo(5369.33, 2)
    expect(run.movingSeconds).toBeCloseTo(2427.48, 2)
    expect(run.elevationMeters).toBe(6)
    expect(run.calories).toBeCloseTo(391.6, 1)
    expect(run.start.getHours()).toBe(18)
    expect(run.start.getDate()).toBe(5)
    const lift = data.activities.find((activity) => activity.sportId === "strength")!
    expect(lift.liftedPounds).toBeCloseTo(508 * 2.2046226218, 4)
  })

  it("merges VO2 max and HRV days into the step day, whatever order the files come in", () => {
    const data = emptyExport()
    ingestJson(JSON.stringify([{ calendarDate: "2026-12-03", vo2MaxValue: 49, maxMet: 14 }]), data)
    ingestJson(
      JSON.stringify([
        { calendarDate: "2026-12-03", metrics: [{ type: "HRV", value: 57 }, { type: "HR", value: 54 }] },
      ]),
      data,
    )
    ingestJson(
      JSON.stringify([
        {
          calendarDate: "2026-12-03",
          totalSteps: 9343,
          totalDistanceMeters: 6764,
          restingHeartRate: 51,
          wellnessStartTimeGmt: "2026-12-03T05:00:00.0",
          wellnessStartTimeLocal: "2026-12-03T00:00:00.0",
        },
      ]),
      data,
    )
    expect(data.dailies).toHaveLength(1)
    expect(data.dailies[0]).toMatchObject({
      steps: 9343,
      distanceMeters: 6764,
      vo2: 49,
      hrv: 57,
      restingHr: 51,
      utcOffsetMinutes: -300,
    })
  })

  it("moves GMT-only sleep times onto the local clock with that day's offset", () => {
    const data = emptyExport()
    ingestJson(
      JSON.stringify([
        {
          calendarDate: "2026-12-04",
          sleepStartTimestampGMT: "2026-12-04T06:52:10.0",
          sleepEndTimestampGMT: "2026-12-04T12:40:10.0",
          deepSleepSeconds: 2520,
          lightSleepSeconds: 13860,
          remSleepSeconds: 3720,
        },
      ]),
      data,
    )
    const [night] = localSleeps(data.sleeps, [
      { date: "2026-12-03", steps: 1, distanceMeters: 0, activeSeconds: 0, calories: 0, restingHr: null, vo2: null, utcOffsetMinutes: -300 },
    ])
    expect(night.bedMinutes).toBe(1 * 60 + 52)
    expect(night.wakeMinutes).toBe(7 * 60 + 40)
  })
})

describe("exportFiles", () => {
  it("reads entries with data descriptors and opens a zip stored inside the zip", async () => {
    const inner = zipSync({ "rony_123.fit": strToU8("PK\u0003\u0004 not a header") }, { level: 0 })
    const chunks: Uint8Array[] = []
    const outer = new Zip((err, chunk) => {
      if (err) throw err
      chunks.push(chunk)
    })
    for (const [name, bytes] of [
      ["DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip", inner],
      ["DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json", strToU8(activities)],
    ] as const) {
      const entry = new ZipDeflate(name, { level: 6 })
      outer.add(entry)
      entry.push(bytes, true)
    }
    outer.end()
    const file = new File(chunks as BlobPart[], "export.zip")
    const files = await exportFiles([file])
    expect(files.map((entry) => entry.name)).toEqual([
      "DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip/rony_123.fit",
      "DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json",
    ])
    const json = await jsonFilesFrom(files)
    const data = emptyExport()
    for (const entry of json) ingestJson(entry.text, data)
    expect(data.activities).toHaveLength(1)
  })

  it("reads an unzipped export folder", async () => {
    const file = new File([activities], "summarizedActivities.json")
    Object.defineProperty(file, "webkitRelativePath", {
      value: "garmin export/DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json",
    })
    const json = await jsonFilesFrom(await exportFiles([file]))
    expect(json).toHaveLength(1)
  })
})
