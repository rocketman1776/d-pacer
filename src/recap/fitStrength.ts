import { Decoder, Stream } from "@garmin/fitsdk"

const KG_TO_LB = 2.2046226218

export type StrengthSet = {
  at: Date | null
  pounds: number
  activityId: string | null
}

export function strengthSetsFromFit(
  bytes: Uint8Array,
  activityId: string | null,
): StrengthSet[] {
  let messages: {
    sessionMesgs?: { sport?: unknown; subSport?: unknown; startTime?: unknown }[]
    setMesgs?: {
      weight?: unknown
      repetitions?: unknown
      setType?: unknown
      startTime?: unknown
      timestamp?: unknown
    }[]
  }
  try {
    const stream = Stream.fromByteArray(bytes)
    if (!Decoder.isFIT(stream)) return []
    const decoder = new Decoder(stream)
    const decoded = decoder.read({
      applyScaleAndOffset: true,
      convertTypesToStrings: true,
      convertDateTimesToDates: true,
    })
    messages = decoded.messages
  } catch {
    return []
  }
  const sessions = messages.sessionMesgs ?? []
  if (!sessions.some((session) => isStrength(session.sport, session.subSport)))
    return []
  const sessionStart =
    sessions.map((session) => asDate(session.startTime)).find(Boolean) ?? null
  const sets: StrengthSet[] = []
  for (const set of messages.setMesgs ?? []) {
    if (set.setType === "rest") continue
    const weightKg = asNumber(set.weight)
    const reps = asNumber(set.repetitions)
    if (weightKg == null || weightKg <= 0 || reps == null || reps <= 0) continue
    sets.push({
      at: asDate(set.startTime) ?? asDate(set.timestamp) ?? sessionStart,
      pounds: weightKg * KG_TO_LB * reps,
      activityId,
    })
  }
  return sets
}

function isStrength(sport: unknown, subSport: unknown): boolean {
  const sub = typeof subSport === "string" ? subSport : ""
  if (sub === "strengthTraining") return true
  const name = typeof sport === "string" ? sport : ""
  return name === "training" && (sub === "" || sub === "generic")
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function asDate(value: unknown): Date | null {
  return value instanceof Date && !Number.isNaN(value.getTime()) ? value : null
}
