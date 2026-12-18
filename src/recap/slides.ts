import { routeFor, type RouteStop } from "./routeMap"
import {
  CAN_KCAL,
  ELEPHANT_LB,
  ESB_FEET,
  ESB_FLOORS,
  PIZZA_KCAL,
  SLICE_KCAL,
  STEPS_PIE_KCAL,
  foodCount,
  formatHour,
  type DayMark,
  type Recap,
  type SportStat,
} from "./stats"

export type SlideView =
  | {
      kind: "intro"
      year: number
      /** The year's total as the hook figure, like "171" and "7.1". */
      totalHours: string
      totalDays: string
      sports: { id: string; name: string; hours: string }[]
    }
  | {
      kind: "sport"
      sport: "running" | "walking" | "cycling"
      miles: string
      city: string | null
      progress: number
      hours: string
      elevationFeet: string | null
      buildings: string | null
      landmark: "esb" | "liberty"
      calories: string | null
      foodCount: string | null
      foodName: string
      foodLine: string | null
    }
  | {
      kind: "lifting"
      hours: string
      calories: string | null
      pounds: string | null
      elephants: number | null
    }
  | {
      kind: "steps"
      miles: string | null
      steps: string
      city: string | null
      progress: number
      passed: boolean
      activeHours: string | null
      best: { date: string; steps: string } | null
      lowest: { date: string; steps: string } | null
      elevationFeet: string | null
      buildings: string | null
      calories: string | null
      foodCount: string | null
      foodLine: string | null
    }
  | {
      kind: "habits"
      streak: string
      range: string
      calendar: DayMark[]
      stickers: string[]
    }
  | {
      kind: "sleep"
      hours: string
      avgScore: string | null
      avgNight: string
      avgBed: string | null
      avgWake: string | null
      best: SleepCard | null
      worst: SleepCard | null
    }
  | {
      kind: "heart"
      beats: string | null
      bpmNote: string | null
      rows: { label: string; value: string; points: (number | null)[] }[]
    }
  | {
      kind: "persona"
      nameTop: string
      nameBig: string
      stat: string
      statSize: number
      label: string
      ring: string
    }
  | {
      kind: "share"
      year: number
      personaTop: string
      personaBig: string
      sports: { id: string; name: string; hours: string }[]
      tiles: { value: string; label: string; color: string }[]
      calendar: DayMark[]
      sample: boolean
    }

type SleepCard = {
  title: string
  score: string
  bed: string
  wake: string
  duration: string
}

export type Slide = {
  id: string
  theme: string
  kicker: string
  title: string
  detail: string
  rows: { label: string; value: string }[]
  line: string
  view: SlideView
  /** Distance slides play the road-trip map for these miles before showing their numbers. */
  mapMiles?: number
}

export function buildSlides(recap: Recap, options?: { sample?: boolean }): Slide[] {
  // The sample deck shows the designed copy, word for word; a real export gets the rotating roasts.
  const designed = options?.sample ?? false
  const slides: Slide[] = [introSlide(recap, designed)]
  pushSport(
    slides,
    recap,
    recap.running,
    "running",
    "You ran",
    "pizzas",
    PIZZA_KCAL,
    designed,
  )
  pushSport(
    slides,
    recap,
    recap.walking,
    "walking",
    "You walked",
    "cans",
    CAN_KCAL,
    designed,
  )
  pushSport(
    slides,
    recap,
    recap.cycling,
    "cycling",
    "You rode",
    "slices",
    SLICE_KCAL,
    designed,
  )
  // The all-day steps slide follows "You rode", ahead of lifting.
  if (recap.steps) slides.push(stepsSlide(recap, designed))
  if (
    recap.strength &&
    (recap.strength.hours >= 1 || recap.strength.calories > 0)
  )
    slides.push(liftingSlide(recap, designed))
  if (recap.habits.streak > 0) slides.push(habitsSlide(recap, designed))
  if (recap.sleep) slides.push(sleepSlide(recap, designed))
  if (recap.heart) slides.push(heartSlide(recap, designed))
  slides.push(personaSlide(recap))
  slides.push(shareSlide(recap, options?.sample ?? false))
  return slides
}

function introSlide(recap: Recap, designed: boolean): Slide {
  const hours = formatHours(recap.totalHours)
  const days = recap.totalDays.toFixed(1)
  const line =
    recap.totalHours <= 0
      ? "The workouts were quiet. The rest of the year still counts."
      : designed
        ? `Total: ${hours} hrs (${days} days). Okay, show-off.`
        : pick(`${recap.year}:intro:${hours}`, [
          `${hours} hrs on the clock. That's ${days} days you simply did not sit down.`,
          `${hours} hours. ${days} days. Your calendar gave up drawing empty boxes.`,
          `${days} days of motion, packed into ${hours} hrs. The couch has a lawyer.`,
          `${hours} hrs, which is ${days} days of not being available.`,
          `Add it up: ${hours} hrs, ${days} days. Your watch is asking for a union.`,
          `${hours} hours across ${days} days. Spare time is a former coworker.`,
        ])
  return {
    id: "intro",
    theme: "intro",
    kicker: `Your ${recap.year}`,
    title: recap.top.length ? "Top activities" : "A quiet year",
    detail: recap.totalHours > 0 ? `${hours} hrs · ${days} days` : "No logged workouts",
    rows: recap.top.map((sport, index) => ({
      label: `${index + 1}  ${sport.name}`,
      value: `${formatHours(sport.hours)} hrs`,
    })),
    line,
    view: {
      kind: "intro",
      year: recap.year,
      totalHours: hours,
      totalDays: days,
      sports: recap.top.map((sport) => ({
        id: sport.id,
        name: sport.name,
        hours: formatHours(sport.hours),
      })),
    },
  }
}

function pushSport(
  slides: Slide[],
  recap: Recap,
  sport: SportStat | null,
  theme: string,
  kicker: string,
  food: string,
  kcalEach: number,
  designed: boolean,
) {
  if (!sport || (sport.miles < 0.5 && sport.hours < 0.5)) return
  const miles = formatMiles(sport.miles)
  const route = routeFor(sport.miles)
  const burned = foodCount(sport.calories, kcalEach)
  const landmarkFeet = theme === "walking" ? 305 : ESB_FEET
  const buildings =
    sport.elevationFeet >= landmarkFeet
      ? formatInt(Math.round(sport.elevationFeet / landmarkFeet))
      : null
  slides.push({
    id: `${theme}-distance`,
    theme,
    mapMiles: sport.miles >= 0.5 ? sport.miles : undefined,
    kicker,
    title: `${miles} miles`,
    detail: route ? routeDetail(route) : `${formatHours(sport.hours)} hours moving`,
    rows: [
      { label: "Hours", value: String(formatHours(sport.hours)) },
      { label: "Climbed", value: `${formatInt(sport.elevationFeet)} ft` },
    ],
    line: designed
      ? designedDistanceLine(theme, miles, route)
      : distanceLine(theme, recap.year, miles, route),
    view: {
      kind: "sport",
      sport: theme as "running" | "walking" | "cycling",
      miles,
      city: route?.city ?? null,
      progress: route ? Math.min(1, sport.miles / route.cityMiles) : 0,
      hours: formatHours(sport.hours),
      elevationFeet: sport.elevationFeet >= 1 ? `${formatInt(sport.elevationFeet)} ft` : null,
      buildings,
      landmark: theme === "walking" ? "liberty" : "esb",
      calories: sport.calories > 0 ? `${formatInt(sport.calories)} kcal` : null,
      foodCount: burned >= 1 ? formatInt(burned) : null,
      foodName: food,
      foodLine:
        burned < 1
          ? null
          : designed
            ? designedFoodLine(burned, food)
            : foodLine(theme, recap.year, burned, food),
    },
  })
}

function stepsSlide(recap: Recap, designed: boolean): Slide {
  const steps = recap.steps!
  const miles =
    steps.miles != null && steps.miles >= 0.5 ? formatMiles(steps.miles) : null
  const route = miles ? routeFor(steps.miles!) : null
  const count = formatInt(steps.count)
  const burned = foodCount(steps.calories, STEPS_PIE_KCAL)
  const feet = steps.elevationFeet
  const buildings =
    feet != null && feet >= ESB_FEET
      ? formatInt(Math.round(feet / ESB_FEET))
      : steps.floors != null && steps.floors >= ESB_FLOORS
        ? formatInt(Math.round(steps.floors / ESB_FLOORS))
        : null
  const line =
    miles && route
      ? designed
        ? route.passedDestination
          ? `${formatInt(route.cityMiles)} miles to ${route.city}. You did ${miles}. Still no tan.`
          : `${miles} miles toward ${route.city}. Still no tan.`
        : stepDistanceLine(recap.year, miles, formatInt(route.cityMiles), route, steps.miles!)
      : `${count} steps in ${recap.year}. The watch kept the tally.`
  return {
    id: "steps",
    theme: "steps",
    mapMiles: miles ? steps.miles! : undefined,
    kicker: "All-day steps",
    title: miles ? `${miles} miles` : count,
    detail: miles ? `${count} steps` : "Steps logged on the watch",
    rows: [
      steps.activeHours >= 1
        ? { label: "Active", value: `${formatHours(steps.activeHours)} hrs` }
        : null,
      steps.calories > 0
        ? { label: "Active kcal", value: formatInt(steps.calories) }
        : null,
    ].filter((row): row is { label: string; value: string } => row != null),
    line,
    view: {
      kind: "steps",
      miles,
      steps: count,
      city: route?.city ?? null,
      progress: route && steps.miles != null ? Math.min(1, steps.miles / route.cityMiles) : 0,
      passed: route != null && steps.miles != null && steps.miles >= route.cityMiles,
      activeHours: steps.activeHours >= 0.5 ? formatHours(steps.activeHours) : null,
      best: steps.best
        ? { date: shortDate(steps.best.date), steps: formatInt(steps.best.count) }
        : null,
      lowest: steps.lowest
        ? { date: shortDate(steps.lowest.date), steps: formatInt(steps.lowest.count) }
        : null,
      elevationFeet: feet != null && feet >= 1 ? `${formatInt(feet)} ft` : null,
      buildings,
      calories: steps.calories > 0 ? `${formatInt(steps.calories)} kcal` : null,
      foodCount: burned >= 1 ? formatInt(burned) : null,
      foodLine:
        burned < 1
          ? null
          : designed
            ? designedFoodLine(burned, "pizzas")
            : foodLine("steps", recap.year, burned, "pizzas"),
    },
  }
}

function liftingSlide(recap: Recap, designed: boolean): Slide {
  const strength = recap.strength!
  const hours = formatHours(strength.hours)
  const elephants =
    strength.liftedPounds != null && strength.liftedPounds > 0
      ? strength.liftedPounds / ELEPHANT_LB
      : null
  const elephantLabel =
    elephants == null
      ? null
      : elephants >= 10
        ? formatInt(elephants)
        : (Math.round(elephants * 10) / 10).toLocaleString("en-US")
  const line =
    elephants != null && elephantLabel && designed
      ? "The elephants are not intimidated. Yet."
      : elephants != null && elephantLabel
      ? pick(`${recap.year}:lift:${elephantLabel}`, [
          `${elephantLabel} elephants, and not one of them flinched.`,
          `You moved ${elephantLabel} elephants. They have a group chat, and you are not in it.`,
          `${elephantLabel} elephants, stacked in theory. In practice they are unimpressed.`,
          `${elephantLabel} elephants of iron. The herd updated its threat level to cute.`,
          `You lifted ${elephantLabel} elephants. They blinked, once, out of politeness.`,
          `${elephantLabel} elephants on the bar, zero elephants concerned.`,
        ])
      : `${hours} hours of strength in ${recap.year}. The bar kept the attendance.`
  return {
    id: "lifting",
    theme: "lifting",
    kicker: strength.liftedPounds ? "Total weight lifted" : "Strength",
    title: elephantLabel ? `${elephantLabel} elephants` : `${hours} hours`,
    detail:
      strength.calories > 0
        ? `${formatInt(strength.calories)} kcal`
        : "Time under the bar",
    rows: [],
    line,
    view: {
      kind: "lifting",
      hours,
      calories: strength.calories > 0 ? `${formatInt(strength.calories)} kcal` : null,
      pounds: strength.liftedPounds ? `${formatInt(strength.liftedPounds)} lb moved` : null,
      elephants: elephants != null && elephants >= 0.05 ? elephants : null,
    },
  }
}

function habitsSlide(recap: Recap, designed: boolean): Slide {
  const { habits } = recap
  const when =
    habits.streakStart && habits.streakStart !== habits.streakEnd
      ? `${shortDate(habits.streakStart)} – ${shortDate(habits.streakEnd)}`
      : shortDate(habits.streakStart)
  const start =
    habits.usualStartHour != null ? formatHour(habits.usualStartHour) : null
  const slot = startSlot(habits)
  const lines = start ? startLines(slot, start) : null
  return {
    id: "habits",
    theme: "habits",
    kicker: "Longest streak",
    title: `${habits.streak} days`,
    detail: [
      when,
      habits.busiestMonth ? `Busiest ${habits.busiestMonth}` : "",
      habits.favoriteDay ? `Most often ${habits.favoriteDay}` : "",
      start ? `Usual start ${start}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    rows: [],
    // Every deck gets the preview's shape: a start-time line, whatever the hour.
    line: lines
      ? designed
        ? slot === "night"
          ? `Most of your workouts start after ${start}. Vampire mode activated.`
          : lines[0]
        : pick(`${recap.year}:habits:${start}`, lines)
      : `${habits.streak} days in a row. The chain held.`,
    view: {
      kind: "habits",
      streak: String(habits.streak),
      range: when ? `${when}, no days off` : "",
      calendar: habits.calendar,
      // Always three stickers, so each lands in the same slot as the preview.
      stickers: [
        START_STICKER[slot],
        `Peaked in ${habits.streakMonth || habits.busiestMonth || "the year"}`,
        `${habits.streak}-day streak`,
      ],
    },
  }
}

type StartSlot = "night" | "dawn" | "morning" | "afternoon" | "evening"

/** Short enough to sit in the first sticker without running into the second. */
const START_STICKER: Record<StartSlot, string> = {
  night: "Night owl",
  dawn: "Dawn patrol",
  morning: "Early bird",
  afternoon: "Afternoon",
  evening: "After work",
}

/** Buckets the usual start by the same rounded hour the slide prints. */
export function startSlot(habits: Recap["habits"]): StartSlot {
  if (habits.usualStartHour == null) {
    if (habits.beforeNoonShare >= 0.5) return "morning"
    return habits.afternoonShare >= 0.5 ? "afternoon" : "evening"
  }
  const hour = ((Math.round(habits.usualStartHour) % 24) + 24) % 24
  if (hour >= 19 || hour < 5) return "night"
  if (hour < 8) return "dawn"
  if (hour < 12) return "morning"
  if (hour < 17) return "afternoon"
  return "evening"
}

/** Foot lines for each start slot, kept about as long as the preview's so they fit. */
function startLines(slot: StartSlot, start: string): string[] {
  switch (slot) {
    case "night":
      return [
        `Most of your workouts start after ${start}. The sun had already quit.`,
        `After ${start} is when you show up. Daylight is a rumor.`,
        `Your usual start is ${start}. The streetlights are your warm-up.`,
        `Most of your workouts start after ${start}. Vampire mode activated.`,
        `You aim at ${start}. Sunrise is a highlight reel you skip.`,
        `${start} is go time. The late show is a workout.`,
      ]
    case "dawn":
      return [
        `Most of your workouts start around ${start}. Roosters are jealous.`,
        `Your usual start is ${start}. The sun shows up after you do.`,
        `${start} is go time. Your alarm clock fears you.`,
        `You lace up around ${start}. Sunrise is your cooldown.`,
      ]
    case "morning":
      return [
        `Most of your workouts start around ${start}. Coffee, then chaos.`,
        `Your usual start is ${start}. Breakfast waits its turn.`,
        `${start} is go time. The morning never stood a chance.`,
        `You lace up around ${start}. Brunch is the finish line.`,
      ]
    case "afternoon":
      return [
        `Most of your workouts start around ${start}. Lunch break, weaponized.`,
        `Your usual start is ${start}. The afternoon slump never found you.`,
        `${start} is go time. Peak sun, peak effort.`,
        `You lace up around ${start}. Naps are for other people.`,
      ]
    case "evening":
      return [
        `Most of your workouts start around ${start}. Clocked out, laced up.`,
        `Your usual start is ${start}. The commute is your warm-up.`,
        `${start} is go time. Happy hour, but make it cardio.`,
        `You lace up around ${start}. Dinner can wait.`,
      ]
  }
}

function sleepSlide(recap: Recap, designed: boolean): Slide {
  const sleep = recap.sleep!
  const days =
    sleep.shutDays >= 10 ? sleep.shutDays.toFixed(0) : sleep.shutDays.toFixed(1)
  const hours = formatHours(sleep.hours)
  return {
    id: "sleep",
    theme: "sleep",
    kicker: "How you slept",
    title: `${days} days`,
    detail: [
      hours + " hrs asleep",
      sleep.avgScore != null ? `Score ${Math.round(sleep.avgScore)}` : "",
      sleep.avgBed ? `Bed ${sleep.avgBed}` : "",
      sleep.avgWake ? `Up ${sleep.avgWake}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    rows: [],
    line: designed
      ? `${days} days with your eyes shut. The year went on without you.`
      : pick(`${recap.year}:sleep:${days}`, [
      `${days} days with your eyes shut. The pillow outranked every hobby.`,
      `${days} days asleep. The alarm is still in mediation.`,
      `${days} days gone to sleep. Morning had to start without an introduction.`,
      `Eyes closed for ${days} days. The blanket has more commitment than your inbox.`,
      `${days} days under the covers. Daylight is requesting a meeting.`,
      `${days} days of ${recap.year}, gone to bed. Wakefulness was the side project.`,
    ]),
    view: {
      kind: "sleep",
      hours: formatInt(Math.floor(sleep.hours)),
      avgScore: sleep.avgScore != null ? String(Math.round(sleep.avgScore)) : null,
      avgNight: formatDuration(sleep.avgNightSeconds),
      avgBed: sleep.avgBed,
      avgWake: sleep.avgWake,
      best: sleep.best ? sleepCard("Best night", sleep.best) : null,
      worst: sleep.worst ? sleepCard("Worst night", sleep.worst) : null,
    },
  }
}

function sleepCard(title: string, night: NonNullable<Recap["sleep"]>["best"] & object): SleepCard {
  return {
    title: `${title} ${shortDate(night.date)}`,
    score: night.score != null ? String(Math.round(night.score)) : "–",
    bed: night.bedMinutes != null ? formatClockMinutes(night.bedMinutes) : "–",
    wake: night.wakeMinutes != null ? formatClockMinutes(night.wakeMinutes) : "–",
    duration: formatDuration(night.seconds),
  }
}

function heartSlide(recap: Recap, designed: boolean): Slide {
  const heart = recap.heart!
  const beats =
    heart.estimatedBeats != null ? formatBeats(heart.estimatedBeats) : null
  const rows = [
    heart.restingHr != null
      ? { label: "Resting", value: `${Math.round(heart.restingHr)} bpm` }
      : null,
    heart.maxHr != null
      ? { label: "Max", value: `${Math.round(heart.maxHr)} bpm` }
      : null,
    heart.vo2Start != null
      ? { label: "VO2 max", value: vo2Text(heart.vo2Start, heart.vo2End) }
      : null,
  ].filter((row): row is { label: string; value: string } => row != null)
  return {
    id: "heart",
    theme: "heart",
    kicker: "Heart",
    title: beats
      ? `${beats}`
      : heart.maxHr != null
        ? `${Math.round(heart.maxHr)} bpm`
        : "All year",
    detail: beats
      ? "Estimated beats this year"
      : "From the workouts in the export",
    rows,
    line: beats && designed
      ? `Your heart showed up every single day. ${beats} times.`
      : beats
      ? pick(`${recap.year}:heart:${beats}`, [
          `Your heart showed up all year. ${beats} beats, none of them phoned in.`,
          `${beats} beats. Your heart kept every appointment.`,
          `Every day, on the job: ${beats} beats and a perfect attendance record.`,
          `${beats} times, your heart did the work without being asked.`,
          `Count it: ${beats} beats. That is a year of not quitting.`,
          `Your heart put in ${beats} beats, and it never asked for a round of applause.`,
        ])
      : `Your heart's high mark was ${Math.round(heart.maxHr ?? heart.restingHr ?? 0)} bpm.`,
    view: {
      kind: "heart",
      beats,
      bpmNote:
        heart.rateBpm != null
          ? `beats this year, about ${Math.round(heart.rateBpm)} bpm${heart.rateFromDailies ? "" : " from workouts"}`
          : null,
      rows: [
        heartRange("Resting HR", heart.restingStart ?? heart.restingHr, heart.restingEnd ?? heart.restingHr, "bpm", heart.monthlyResting),
        heartRange("Max heart rate", heart.maxStart ?? heart.maxHr, heart.maxEnd ?? heart.maxHr, "bpm", heart.monthlyMax),
        heartRange("VO2 max", heart.vo2Start, heart.vo2End, "", heart.monthlyVo2),
        heartRange("HRV", heart.hrvStart, heart.hrvEnd, "ms", heart.monthlyHrv),
      ].filter((row): row is { label: string; value: string; points: (number | null)[] } => row != null),
    },
  }
}

function heartRange(
  label: string,
  start: number | null,
  end: number | null,
  unit: string,
  points: (number | null)[],
): { label: string; value: string; points: (number | null)[] } | null {
  if (start == null && end == null) return null
  const suffix = unit ? ` ${unit}` : ""
  const same = start != null && end != null && Math.abs(end - start) < (unit === "" ? 0.05 : 0.5)
  const text = (value: number) => (unit === "" ? value.toFixed(1) : String(Math.round(value)))
  const value =
    start != null && end != null && !same
      ? `${text(start)} → ${text(end)}${suffix}`
      : `${text((end ?? start) as number)}${suffix}`
  return { label, value, points }
}

function personaSlide(recap: Recap): Slide {
  const card = personaCard(recap)
  return {
    id: "persona",
    theme: "persona",
    kicker: `${recap.year} persona`,
    title: `${card.nameTop} ${card.nameBig}`,
    detail: "",
    rows: [],
    line: card.line,
    view: {
      kind: "persona",
      nameTop: card.nameTop,
      nameBig: card.nameBig,
      stat: card.stat,
      statSize: card.statSize,
      label: card.label,
      ring: card.ring,
    },
  }
}

function shareSlide(recap: Recap, sample: boolean): Slide {
  const rows = [
    recap.running
      ? { label: "Miles ran", value: `${formatMiles(recap.running.miles)} mi` }
      : null,
    recap.steps
      ? { label: "Total steps", value: formatInt(recap.steps.count) }
      : null,
    recap.habits.streak > 0
      ? { label: "Day streak", value: `${recap.habits.streak} days` }
      : null,
    recap.sleep
      ? { label: "Hours slept", value: `${formatInt(Math.floor(recap.sleep.hours))} hrs` }
      : null,
  ].filter((row): row is { label: string; value: string } => row != null)
  const card = personaCard(recap)
  const line = sample
    ? "This sample year is made up, so you can see the shape before you drop a zip."
    : `This is ${recap.year}, counted from your Garmin export.`
  return {
    id: "share",
    theme: "share",
    kicker: String(recap.year),
    title: "Your recap",
    detail: "Share it, or start over with another export.",
    rows,
    line,
    view: {
      kind: "share",
      year: recap.year,
      personaTop: card.nameTop,
      personaBig: card.nameBig,
      sports: recap.top.map((sport) => ({
        id: sport.id,
        name: sport.name,
        hours: formatHours(sport.hours),
      })),
      tiles: rows.map((row) => ({
        value: row.value,
        label: row.label,
        color:
          row.label === "Miles ran"
            ? "#FF5A1F"
            : row.label === "Total steps"
              ? "#38E8C6"
              : row.label === "Day streak"
                ? "#FFC300"
                : "#B69CFF",
      })),
      calendar: recap.habits.calendar,
      sample,
    },
  }
}

function distanceLine(
  theme: string,
  year: number,
  miles: string,
  route: RouteStop | null,
): string {
  if (!route) return `${miles} miles in ${year}.`
  const { city, waypoint } = route
  if (route.passedDestination) {
    return pick(`${year}:${theme}:far:${miles}`, [
      `${miles} miles. You went past ${city} and kept the receipt for the extra.`,
      `${city} was ${formatInt(route.cityMiles)} miles. You did ${miles} and still had road left.`,
      `${miles} miles puts ${city} behind you.`,
    ])
  }
  if (theme === "running") {
    return waypoint
      ? pick(`${year}:run:${miles}:${city}`, [
          `${miles} miles toward ${city}. ${waypoint} was a blur in the mirror.`,
          `Pointed at ${city} for ${miles} miles, and ${waypoint} never even got a pit stop.`,
          `${miles} miles, ${city} on the sign, ${waypoint} already in the rearview.`,
          `${waypoint} was mile-marker trivia. ${city} is the bet. You put ${miles} miles on it.`,
          `${miles} miles toward ${city}, and ${waypoint} only counts as a town you outran.`,
          `${city} or bust, ${miles} miles in. ${waypoint} can tell its friends.`,
        ])
      : `${miles} miles toward ${city}. The trip is underway.`
  }
  if (theme === "walking") {
    return waypoint
      ? pick(`${year}:walk:${miles}:${city}`, [
          `${miles} miles toward ${city}, past ${waypoint}, and the soles are writing their memoirs.`,
          `${city} is ${miles} miles of your shoes negotiating a severance. ${waypoint} already signed off.`,
          `${miles} miles aimed at ${city}. Past ${waypoint}, the left shoe wants a transfer.`,
          `You walked ${miles} miles toward ${city}. Past ${waypoint}, footwear entered witness protection.`,
          `${city}, ${miles} miles out, by way of ${waypoint}. Every step was a formal objection from the insole.`,
          `${miles} miles toward ${city}. ${waypoint} is behind you. The shoes showed up. Enthusiasm did not.`,
        ])
      : `${miles} miles toward ${city}. The shoes are taking notes.`
  }
  return waypoint
    ? pick(`${year}:bike:${miles}:${city}`, [
        `${miles} miles toward ${city}. ${waypoint} was a lap marker, not a destination.`,
        `${city} is the heading. ${waypoint} already happened. ${miles} miles and the bike still wants the map.`,
        `${miles} miles, ${city} on the horizon, ${waypoint} in the spoke-count.`,
        `You rolled ${miles} miles toward ${city} and ${waypoint} only got a drive-by.`,
        `${waypoint} was a checkpoint. ${city} is the dare. ${miles} miles says you meant it.`,
        `${miles} miles toward ${city}, with ${waypoint} already checked off like a warm-up.`,
      ])
    : `${miles} miles toward ${city}. The bike is still pointed that way.`
}

function stepDistanceLine(
  year: number,
  miles: string,
  cityMiles: string,
  route: RouteStop,
  actualMiles: number,
): string {
  if (route.passedDestination || actualMiles >= route.cityMiles) {
    return pick(`${year}:steps:past:${miles}:${route.city}`, [
      `${route.city} is ${cityMiles} miles. You did ${miles} and kept the extra for spite.`,
      `The map said ${cityMiles} miles to ${route.city}. Your feet said ${miles} and did not ask permission.`,
      `${miles} miles on the year. ${route.city} was only ${cityMiles}. The surplus has no return address.`,
      `${route.city} was a ${cityMiles}-mile idea. You cashed it at ${miles}.`,
      `You owed the map ${cityMiles} miles to ${route.city} and paid ${miles}, tip included.`,
      `${cityMiles} miles gets you to ${route.city}. ${miles} means you overshot the welcome sign.`,
    ])
  }
  const waypoint = route.waypoint ? ` Past ${route.waypoint}.` : ""
  return pick(`${year}:steps:toward:${miles}:${route.city}`, [
    `${miles} miles toward ${route.city}.${waypoint} The city is ${cityMiles} miles out.`,
    `${cityMiles} miles would land you in ${route.city}. You have ${miles}.${waypoint}`,
    `${miles} of the ${cityMiles} miles to ${route.city} are already on the watch.${waypoint}`,
    `Heading for ${route.city}, ${cityMiles} miles away. This year covered ${miles}.${waypoint}`,
    `${route.city} is still ahead at ${cityMiles} miles. You put ${miles} on the route.${waypoint}`,
    `${miles} miles down, ${route.city} at ${cityMiles}.${waypoint}`,
  ])
}

function foodLine(
  theme: string,
  year: number,
  count: number,
  food: string,
): string {
  const n = formatInt(count)
  if (theme === "running") {
    return pick(`${year}:run-food:${n}`, [
      `${n} ${food} burned. The oven is up at the half.`,
      `Burned ${n} ${food}. That is a profit margin made of cheese.`,
      `${n} ${food} out the door. The box is the witness.`,
      `${n} ${food} burned. The slice department stayed busy.`,
      `You burned ${n} ${food}. Dinner has competition.`,
      `${n} ${food} on the workout tab. The crust is taking this personally.`,
    ])
  }
  if (theme === "walking") {
    return pick(`${year}:walk-food:${n}`, [
      `${n} ${food} burned. The fridge is running a surplus of effort.`,
      `Burned ${n} ${food}. The cooler has a season to answer for.`,
      `${n} ${food} out. Carbonation is coaching this one.`,
      `You burned ${n} ${food}. Sugar took notes and lost.`,
      `${n} ${food} of effort. Recycling knows you by name.`,
      `${n} ${food} burned. The vending machine is the real training log.`,
    ])
  }
  if (theme === "steps") {
    return pick(`${year}:steps-food:${n}`, [
      `${n} ${food} burned. Carryout won nothing. The steps did.`,
      `Burned ${n} ${food}. The pizzeria should be on the sponsor list for the sidewalk.`,
      `${n} ${food} out. The ledger leans the sidewalk.`,
      `You burned ${n} ${food}. The crust never got a vote.`,
      `${n} ${food} of effort. The oven got the last word from the watch.`,
      `${n} ${food} burned. Extra miles were the real cooldown.`,
    ])
  }
  return pick(`${year}:bike-food:${n}`, [
    `${n} ${food} burned. The box is ahead on the scoreboard.`,
    `Burned ${n} ${food}. Dinner is doing intervals of its own.`,
    `${n} ${food} out. The crust has a longer contract.`,
    `You burned ${n} ${food}. Leftovers are not the point.`,
    `${n} ${food} of work. The pie chart is mostly effort.`,
    `${n} ${food} burned. The delivery driver has you on speed dial for the ride, not the order.`,
  ])
}

function personaCard(recap: Recap): {
  nameTop: string
  nameBig: string
  stat: string
  statSize: number
  label: string
  ring: string
  line: string
} {
  const pct = (share: number) => `${Math.round(share * 100)}%`
  const hours = (value: number) => formatHours(value)
  switch (recap.persona) {
    case "iron":
      return {
        nameTop: "The iron",
        nameBig: "Addict",
        stat: hours(recap.strength?.hours ?? 0),
        statSize: 44,
        label: "LIFT HOURS",
        ring: "Cardio asked to speak · did not take the meeting ·",
        line: "Cardio is a rumor.",
      }
    case "explorer":
      return {
        nameTop: "The",
        nameBig: "Explorer",
        stat: String(recap.habits.sportCount),
        statSize: 52,
        label: "SPORTS",
        ring: "Bored of a sport before it learns your name ·",
        line: "Commitment issues, but make it athletic.",
      }
    case "weekend":
      return {
        nameTop: "The weekend",
        nameBig: "Warrior",
        stat: pct(recap.habits.weekendShare),
        statSize: 40,
        label: "SAT & SUN",
        ring: "Monday through Friday is a waiting room ·",
        line: "Monday through Friday? Never heard of them.",
      }
    case "night":
      return {
        nameTop: "The night owl",
        nameBig: "Menace",
        stat: recap.habits.usualStartHour != null ? formatHour(recap.habits.usualStartHour) : "Late",
        statSize: 36,
        label: "START TIME",
        ring: "Civilized hours are a costume you outgrew ·",
        line: "Your neighbors know your footsteps.",
      }
    case "comeback":
      return {
        nameTop: "The comeback",
        nameBig: "Kid",
        stat: `${hours(recap.habits.earlyHours)} → ${hours(recap.habits.lateHours)}`,
        statSize: 26,
        label: "HOURS",
        ring: "The opening months were a bit you committed to ·",
        line: "Started slow, finished hot.",
      }
    case "sleep":
      return {
        nameTop: "The sleep",
        nameBig: "Champion",
        stat: recap.sleep?.avgScore != null ? String(Math.round(recap.sleep.avgScore)) : "–",
        statSize: 44,
        label: "SLEEP SCORE",
        ring: "You are annoyingly good. Everyone else fakes. ·",
        line: "You treat sleep like a sport. Honestly, respect.",
      }
    case "heart": {
      const heart = recap.heart
      const resting =
        heart?.restingStart != null &&
        heart.restingEnd != null &&
        heart.restingEnd <= heart.restingStart - 2
      const stat = resting
        ? `${Math.round(heart!.restingStart!)} → ${Math.round(heart!.restingEnd!)}`
        : heart?.vo2Start != null && heart.vo2End != null
          ? `${heart.vo2Start.toFixed(0)} → ${heart.vo2End.toFixed(0)}`
          : "Up"
      return {
        nameTop: "The heart",
        nameBig: "Climber",
        stat,
        statSize: 28,
        label: resting ? "RESTING HR" : "VO2 MAX",
        ring: resting
          ? "Your heart got efficient and a little smug ·"
          : "The pump put in a promotion year ·",
        line: "Your heart spent the year getting harder to impress.",
      }
    }
    case "mileage":
      return {
        nameTop: "The mileage",
        nameBig: "Fiend",
        stat: formatMiles(recap.running?.miles ?? 0),
        statSize: 28,
        label: "RUN MILES",
        ring: `${formatMiles(recap.running?.miles ?? 0)} running miles. Every other sport is a cameo. ·`,
        line: "If it has no mile marker, it was a warmup.",
      }
    case "dawn":
      return {
        nameTop: "The dawn",
        nameBig: "Patrol",
        stat: pct(recap.habits.beforeNoonShare),
        statSize: 40,
        label: "BEFORE NOON",
        ring: "Museum of workouts you already finished ·",
        line: "Lunch is the cooldown.",
      }
    case "afternoon":
      return {
        nameTop: "The afternoon",
        nameBig: "Regular",
        stat: pct(recap.habits.afternoonShare),
        statSize: 40,
        label: "AFTERNOON",
        ring: "Morning keeps the lights on for someone else ·",
        line: "You let the morning happen to someone else.",
      }
    default:
      return {
        nameTop: "The relentless",
        nameBig: "Grinder",
        stat: String(recap.habits.streak),
        statSize: 44,
        label: "DAYS STRAIGHT",
        ring: "Rest can knock. You do not answer. Rest can knock.",
        line: "Rest days are a myth to you.",
      }
  }
}

function routeDetail(route: RouteStop): string {
  if (route.passedDestination) return `Past ${route.city}`
  return route.waypoint
    ? `Toward ${route.city} · past ${route.waypoint}`
    : `Toward ${route.city}`
}

function vo2Text(start: number, end: number | null): string {
  if (end == null || Math.abs(end - start) < 0.05) return start.toFixed(1)
  return `${start.toFixed(1)} → ${end.toFixed(1)}`
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60))
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return `${hours}h ${minutes}m`
}

function formatClockMinutes(minutes: number): string {
  const rounded = ((Math.round(minutes) % (24 * 60)) + 24 * 60) % (24 * 60)
  const hour24 = Math.floor(rounded / 60)
  const minute = rounded % 60
  const suffix = hour24 >= 12 ? "PM" : "AM"
  const hour = hour24 % 12 || 12
  return `${hour}:${String(minute).padStart(2, "0")} ${suffix}`
}

function shortDate(key: string): string {
  if (!key) return ""
  const [, month, day] = key.split("-").map(Number)
  const names = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ]
  return `${names[month - 1]} ${day}`
}

export function formatInt(value: number): string {
  return Math.round(value).toLocaleString("en-US")
}

function formatMiles(miles: number): string {
  if (miles >= 100) return formatInt(miles)
  const rounded = Math.round(miles * 10) / 10
  return rounded.toLocaleString("en-US")
}

function formatHours(hours: number): string {
  if (hours >= 10) return formatInt(hours)
  return (Math.round(hours * 10) / 10).toLocaleString("en-US")
}

function formatBeats(beats: number): string {
  if (beats >= 1_000_000) {
    const millions = beats / 1_000_000
    return `${Number(millions.toFixed(1)).toLocaleString("en-US")} million`
  }
  return formatInt(beats)
}

function pick(seed: string, options: string[]): string {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return options[(hash >>> 0) % options.length]
}

function designedDistanceLine(
  theme: string,
  miles: string,
  route: RouteStop | null,
): string {
  if (!route) return `${miles} miles this year.`
  if (route.passedDestination) {
    return theme === "walking"
      ? `${miles} miles, past ${route.city}. Your shoes filed a complaint.`
      : `${miles} miles, past ${route.city}. Still no tan.`
  }
  if (theme === "walking") {
    return `${miles} miles toward ${route.city}. Your shoes filed a complaint.`
  }
  return route.waypoint
    ? `${miles} miles toward ${route.city}. Past ${route.waypoint}. Still no tan.`
    : `${miles} miles toward ${route.city}. Still no tan.`
}

/** "You ate 50": the next round number above what was burned, with a little extra. */
export function eatenCount(burned: number): number {
  const step = burned < 100 ? 10 : burned < 200 ? 50 : 100
  return Math.ceil((burned * 1.1) / step) * step
}

function designedFoodLine(burned: number, food: string): string {
  const verb = food === "cans" ? "drank" : "ate"
  return `${formatInt(burned)} ${food} burned. You ${verb} ${formatInt(eatenCount(burned))}. We did the math.`
}
