import type { Activity, Daily, ExportData, SleepNight } from "./types"

/** A short made-up year so the page can be tried before an export is ready. */
export function sampleExport(): ExportData {
  const activities: Activity[] = []
  const add = (
    sportId: string,
    sportName: string,
    index: number,
    month: number,
    day: number,
    hour: number,
    meters: number,
    seconds: number,
    calories: number,
  ) => {
    activities.push({
      id: `${sportId}-${index}`,
      sportId,
      sportName,
      start: new Date(2023, month, day, hour, 10),
      distanceMeters: meters,
      movingSeconds: seconds,
      elevationMeters: Math.round(meters / 80),
      calories,
      maxHr: sportId === "strength" ? null : 168,
      avgHr: sportId === "strength" ? null : 142,
    })
  }
  for (let i = 0; i < 16; i++)
    add("running", "Running", i, 3 + (i % 5), 2 + (i % 26), 7, 7000, 2500, 520)
  for (let i = 0; i < 8; i++)
    add("cycling", "Cycling", i, 5, 3 + i * 3, 8, 18000, 3600, 700)
  for (let i = 0; i < 6; i++)
    add("walking", "Walking", i, 8, 4 + i * 2, 9, 4000, 3200, 220)
  for (let i = 0; i < 5; i++) add("yoga", "Yoga", i, 9, 2 + i, 18, 0, 3600, 180)
  for (let i = 0; i < 5; i++)
    add("running", "Running", 100 + i, 6, 10 + i, 7, 5000, 1800, 400)

  const dailies: Daily[] = []
  for (let day = 1; day <= 40; day++) {
    const month = day <= 28 ? 4 : 5
    const dateDay = day <= 28 ? day : day - 28
    dailies.push({
      date: `2023-${String(month).padStart(2, "0")}-${String(dateDay).padStart(2, "0")}`,
      steps: 9000 + day * 10,
      distanceMeters: 6500,
      activeSeconds: 2400,
      calories: 280,
      restingHr: 54,
      vo2: day < 20 ? 46 : 47,
    })
  }
  dailies.push({
    date: "2023-02-03",
    steps: 412,
    distanceMeters: 300,
    activeSeconds: 180,
    calories: 20,
    restingHr: 54,
    vo2: 46,
  })

  const sleeps: SleepNight[] = []
  for (let day = 1; day <= 24; day++) {
    sleeps.push({
      date: `2023-04-${String(day).padStart(2, "0")}`,
      seconds: 7 * 3600,
      score: 74,
      bedMinutes: 23 * 60 + 10,
      wakeMinutes: 6 * 60 + 20,
    })
  }
  sleeps.push({
    date: "2023-03-14",
    seconds: 3 * 3600 + 12 * 60,
    score: 31,
    bedMinutes: 2 * 60,
    wakeMinutes: 5 * 60 + 12,
  })

  return { activities, dailies, sleeps }
}
