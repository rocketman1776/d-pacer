import { Encoder, Profile } from "@garmin/fitsdk"
import { describe, expect, it } from "vitest"
import { strengthSetsFromFit } from "./fitStrength"

function activityFit(options: {
  sport: string
  subSport: string
  sets: { weight?: number; repetitions?: number; setType: string }[]
}): Uint8Array {
  const encoder = new Encoder()
  const start = new Date(Date.UTC(2024, 5, 2, 15, 0, 0))
  const write = (mesgNum: number, mesg: Record<string, unknown>) => {
    encoder.onMesg(mesgNum, mesg)
  }
  write(Profile.MesgNum.FILE_ID, {
    type: "activity",
    manufacturer: "development",
    product: 1,
    timeCreated: start,
  })
  write(Profile.MesgNum.SESSION, {
    sport: options.sport,
    subSport: options.subSport,
    startTime: start,
  })
  for (const set of options.sets) {
    write(Profile.MesgNum.SET, {
      setType: set.setType,
      weight: set.weight,
      repetitions: set.repetitions,
      startTime: start,
    })
  }
  return encoder.close()
}

describe("strengthSetsFromFit", () => {
  it("sums weighted sets and skips rest sets and sets with no weight", () => {
    const sets = strengthSetsFromFit(
      activityFit({
        sport: "training",
        subSport: "strengthTraining",
        sets: [
          { setType: "active", weight: 20, repetitions: 10 },
          { setType: "active", repetitions: 12 },
          { setType: "rest", weight: 20, repetitions: 8 },
        ],
      }),
      "42",
    )
    expect(sets).toHaveLength(1)
    expect(sets[0].activityId).toBe("42")
    expect(sets[0].pounds).toBeCloseTo(20 * 2.2046226218 * 10, 4)
  })

  it("ignores a file that is not a strength session", () => {
    const sets = strengthSetsFromFit(
      activityFit({
        sport: "running",
        subSport: "generic",
        sets: [{ setType: "active", weight: 20, repetitions: 10 }],
      }),
      "9",
    )
    expect(sets).toEqual([])
  })
})
