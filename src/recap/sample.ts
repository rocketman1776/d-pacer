import { buildRecap, type Recap } from "./stats"
import type { Activity, Daily, ExportData, SleepNight } from "./types"

const MILE = 1609.344
const FOOT = 0.3048
const YEAR = 2026

const POSTER_SPORT: Record<string, [string, string]> = {
  R: ["running", "Running"],
  B: ["cycling", "Cycling"],
  L: ["strength", "Strength"],
  W: ["walking", "Walking"],
  Y: ["yoga", "Yoga"],
}

const POSTER_DAYS = [
  "BWLRLLBLLBLRBLYBBR.RYBRLRRWLRBR",
  ".......R..B......RR..Y.R...L",
  "LB....BB.L.RRBYW.RR.Y..W..WL...",
  ".B..RB...BR.WLR..L.L..L.RL...B",
  "BB.R..RRL.YLB..BR....WL...L.LRY",
  "B.R.YRB..B.B.L.Y.BRYW..WR.....",
  "..WLRRB..YRLBW...L.....WR...BW.",
  "RRWWLYRBRWRRLRBLBWLBRWBRRWRWRRL",
  "WLRRWLRWBBRLBRYBYRWWL.LR.RBBBB",
  "R..BWR...BB..R.WL.L...BRRBBRL.B",
  "L.BLW..LR..B.L..BB.L.R..RL...B",
  "B...B.R.BRBWL....RWBYRWLRB....R",
]

/** Days with a second, shorter workout. The calendar splits those cells diagonally. */
const POSTER_SECOND = [
  ".L...R..B.R...B..B......L....L.",
  "..................L....B....",
  "..............RY..........YW...",
  ".....R.......................L",
  ".......BR......................",
  "...............R...B..........",
  ".........W.R............L...LR.",
  "...L...YB..................L.B.",
  ".......B..................Y...",
  ".....B...RW............L....Y..",
  "...RR...................L.....",
  "..........W......Y....B.W......",
]

/** The 2026 story from the picked slides, so the sample preview matches that year. */
export function sampleExport(): ExportData {
  const activities: Activity[] = [
    {
      id: "cycling-2026",
      sportId: "cycling",
      sportName: "Cycling",
      start: new Date(YEAR, 0, 1, 20, 0),
      distanceMeters: 2846 * MILE,
      movingSeconds: 168 * 3600,
      elevationMeters: 117774 * FOOT,
      calories: 117600,
      maxHr: 176,
      avgHr: 138,
    },
    {
      id: "running-2026",
      sportId: "running",
      sportName: "Running",
      start: new Date(YEAR, 0, 4, 20, 0),
      distanceMeters: 1284 * MILE,
      movingSeconds: 142 * 3600,
      elevationMeters: 29080 * FOOT,
      calories: 89880,
      maxHr: null,
      avgHr: 154,
    },
    {
      id: "strength-2026",
      sportId: "strength",
      sportName: "Strength",
      start: new Date(YEAR, 0, 3, 20, 30),
      distanceMeters: 0,
      movingSeconds: 88 * 3600,
      elevationMeters: 0,
      calories: 38640,
      maxHr: null,
      avgHr: null,
      liftedPounds: 1_105_000,
    },
    {
      id: "walking-2026",
      sportId: "walking",
      sportName: "Walking",
      start: new Date(YEAR, 7, 3, 20, 0),
      distanceMeters: 312 * MILE,
      movingSeconds: 41 * 3600,
      elevationMeters: 7270 * FOOT,
      calories: 28040,
      maxHr: 188,
      avgHr: 112,
    },
    {
      id: "yoga-2026",
      sportId: "yoga",
      sportName: "Yoga",
      start: new Date(YEAR, 0, 15, 21, 0),
      distanceMeters: 0,
      movingSeconds: 18 * 3600,
      elevationMeters: 0,
      calories: 5400,
      maxHr: null,
      avgHr: 96,
    },
  ]

  const maxByMonth = [176, 176, 176, 182, 184, 186, 190, 188, 192, 194, 194, 194]
  for (const month of [1, 2, 3, 4, 5, 6, 8, 9, 10, 11]) {
    const runningDay = POSTER_DAYS[month].indexOf("R") + 1
    activities.push({
      id: `hr-${month}`,
      sportId: "running",
      sportName: "Running",
      start: new Date(YEAR, month, runningDay || 15, 20, 0),
      distanceMeters: 0,
      movingSeconds: 1,
      elevationMeters: 0,
      calories: 0,
      maxHr: maxByMonth[month] ?? 180,
      avgHr: 140,
    })
  }

  // The picked calendar, minus the days that would stretch the 47-day run past Aug 3–Sep 18.
  const skip = new Set(["2026-08-01", "2026-08-02", "2026-09-19", "2026-09-20", "2026-09-21"])
  const posterDay = (code: string, month: number, day: number, seconds: number) => {
    const sport = POSTER_SPORT[code]
    if (!sport) return
    const date = `${YEAR}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    if (skip.has(date)) return
    activities.push({
      id: `day-${date}-${seconds}`,
      sportId: sport[0],
      sportName: sport[1],
      start: new Date(YEAR, month, day, 20, 15),
      distanceMeters: 0,
      movingSeconds: seconds,
      elevationMeters: 0,
      calories: 0,
      maxHr: null,
      avgHr: null,
    })
  }
  POSTER_DAYS.forEach((row, month) => {
    for (let index = 0; index < row.length; index++) {
      posterDay(row[index], month, index + 1, 2)
      posterDay(POSTER_SECOND[month][index], month, index + 1, 1)
    }
  })

  const dailies: Daily[] = []
  const dayCount = 365
  let index = 0
  for (let month = 0; month < 12; month++) {
    const days = new Date(YEAR, month + 1, 0).getDate()
    for (let day = 1; day <= days; day++) {
      const t = index / (dayCount - 1)
      const date = `${YEAR}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
      let steps = 9800
      if (month === 1 && day === 3) steps = 412
      if (month === 9 && day === 12) steps = 41882
      dailies.push({
        date,
        steps,
        distanceMeters: (2460 * MILE) / dayCount,
        activeSeconds: (523 * 3600) / dayCount,
        calories: 241500 / dayCount,
        restingHr: band(t, 54, 52),
        avgHr: 70,
        vo2: band(t, 52.4, 48.6),
        hrv: band(t, 58, 41),
        floorsMeters: (46528 * FOOT) / dayCount,
      })
      index += 1
    }
  }

  const sleeps: SleepNight[] = []
  for (let month = 0; month < 12; month++) {
    const days = new Date(YEAR, month + 1, 0).getDate()
    for (let day = 1; day <= days; day++) {
      const date = `${YEAR}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
      if (date === "2026-06-21") {
        sleeps.push({
          date,
          seconds: 9 * 3600 + 4 * 60,
          score: 96,
          bedMinutes: 22 * 60 + 12,
          wakeMinutes: 7 * 60 + 16,
        })
        continue
      }
      if (date === "2026-03-14") {
        sleeps.push({
          date,
          seconds: 3 * 3600 + 12 * 60,
          score: 31,
          bedMinutes: 2 * 60 + 40,
          wakeMinutes: 5 * 60 + 52,
        })
        continue
      }
      sleeps.push({
        date,
        seconds: 5 * 3600 + 37 * 60 + 53,
        score: 61,
        bedMinutes: 1 * 60 + 14,
        wakeMinutes: 6 * 60 + 52,
      })
    }
  }

  return { activities, dailies, sleeps }
}

function band(t: number, start: number, end: number): number {
  if (t < 0.25) return start
  if (t > 0.75) return end
  return start + ((t - 0.25) / 0.5) * (end - start)
}

/** The sample recap. The designed deck ends on The Relentless Grinder, so the sample pins it. */
export function sampleRecap(): Recap | null {
  const recap = buildRecap(sampleExport())
  return recap ? { ...recap, persona: "grinder" } : null
}
