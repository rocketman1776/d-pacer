import type { StrengthSet } from "./fitStrength"

export type { StrengthSet }

export type Activity = {
  id: string
  sportId: string
  sportName: string
  start: Date
  distanceMeters: number
  movingSeconds: number
  elevationMeters: number
  calories: number
  maxHr: number | null
  avgHr: number | null
  liftedPounds?: number | null
}

export type Daily = {
  date: string
  steps: number
  distanceMeters: number
  activeSeconds: number
  calories: number
  restingHr: number | null
  /** All-day average heart rate, when the export has one. */
  avgHr?: number | null
  vo2: number | null
  floors?: number | null
  floorsMeters?: number | null
  hrv?: number | null
}

export type SleepNight = {
  date: string
  seconds: number
  score: number | null
  bedMinutes: number | null
  wakeMinutes: number | null
}

export type ExportData = {
  activities: Activity[]
  dailies: Daily[]
  sleeps: SleepNight[]
  strengthSets?: StrengthSet[]
}

export function emptyExport(): ExportData {
  return { activities: [], dailies: [], sleeps: [], strengthSets: [] }
}
