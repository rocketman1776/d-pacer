import {
  PIZZA_KCAL,
  SANDWICH_KCAL,
  SLICE_KCAL,
  foodCount,
  formatHour,
  routeFor,
  type PersonaKey,
  type Recap,
  type RouteStop,
  type SportStat,
} from "./stats"

export type Slide = {
  id: string
  theme: string
  kicker: string
  title: string
  detail: string
  rows: { label: string; value: string }[]
  line: string
}

export function buildSlides(recap: Recap, options?: { sample?: boolean }): Slide[] {
  const slides: Slide[] = [introSlide(recap)]
  pushSport(
    slides,
    recap,
    recap.running,
    "running",
    "You ran",
    "pizzas",
    PIZZA_KCAL,
  )
  pushSport(
    slides,
    recap,
    recap.walking,
    "walking",
    "You walked",
    "sandwiches",
    SANDWICH_KCAL,
  )
  pushSport(
    slides,
    recap,
    recap.cycling,
    "cycling",
    "You rode",
    "slices",
    SLICE_KCAL,
  )
  if (
    recap.strength &&
    (recap.strength.hours >= 1 || recap.strength.calories > 0)
  )
    slides.push(liftingSlide(recap))
  if (recap.steps) {
    slides.push(stepsSlide(recap))
    const burned = foodCount(recap.steps.calories, PIZZA_KCAL)
    if (burned >= 1) {
      slides.push({
        id: "steps-food",
        theme: "steps",
        kicker: "Active calories",
        title: `${formatInt(burned)} pizzas`,
        detail: `${formatInt(recap.steps.calories)} kcal`,
        rows: [],
        line: foodLine("steps", recap.year, burned, "pizzas"),
      })
    }
  }
  if (recap.habits.streak > 0) slides.push(habitsSlide(recap))
  if (recap.sleep) slides.push(sleepSlide(recap))
  if (recap.heart) slides.push(heartSlide(recap))
  slides.push(personaSlide(recap))
  slides.push(shareSlide(recap, options?.sample ?? false))
  return slides
}

function introSlide(recap: Recap): Slide {
  const hours = formatHours(recap.totalHours)
  const days = recap.totalDays.toFixed(1)
  return {
    id: "intro",
    theme: "intro",
    kicker: `Your ${recap.year}`,
    title: recap.top.length ? "Top activities" : "A quiet year",
    detail:
      recap.totalHours > 0
        ? `${hours} hrs · ${days} days`
        : "No logged workouts",
    rows: recap.top.map((sport, index) => ({
      label: `${index + 1}  ${sport.name}`,
      value: `${formatHours(sport.hours)} hrs`,
    })),
    line:
      recap.totalHours <= 0
        ? "The workouts were quiet. The rest of the year still counts."
        : withRoasts(
            pick(`${recap.year}:intro:${hours}`, [
              `${hours} hrs on the clock. That's ${days} days you simply did not sit down.`,
              `${hours} hours. ${days} days. Your calendar gave up drawing empty boxes.`,
              `${days} days of motion, packed into ${hours} hrs. The couch has a lawyer.`,
              `${hours} hrs, which is ${days} days of not being available.`,
              `Add it up: ${hours} hrs, ${days} days. Your watch is asking for a union.`,
              `${hours} hours across ${days} days. Spare time is a former coworker.`,
            ]),
            [
              "Your watch needs a nap.",
              recap.totalHours >= 100 ? `${hours} hours. Okay, show-off.` : "",
            ],
          ),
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
) {
  if (!sport || (sport.miles < 0.5 && sport.hours < 0.5)) return
  const miles = formatMiles(sport.miles)
  const route = routeFor(sport.miles)
  slides.push({
    id: `${theme}-distance`,
    theme,
    kicker,
    title: `${miles} miles`,
    detail: route
      ? routeDetail(route)
      : `${formatHours(sport.hours)} hours moving`,
    rows: [
      { label: "Hours", value: String(formatHours(sport.hours)) },
      { label: "Climbed", value: `${formatInt(sport.elevationFeet)} ft` },
    ],
    line: withRoasts(distanceLine(theme, recap.year, miles, route), [
      theme === "running" ? "And you still didn't get a tan." : "",
      theme === "cycling"
        ? route?.passedDestination || sport.miles >= 100
          ? "Okay, show-off."
          : "Your watch needs a nap."
        : "",
    ]),
  })
  const burned = foodCount(sport.calories, kcalEach)
  if (burned >= 1) {
    slides.push({
      id: `${theme}-food`,
      theme,
      kicker: "Calories burned",
      title: `${formatInt(burned)} ${food}`,
      detail: `${formatInt(sport.calories)} kcal`,
      rows: [],
      line: withRoasts(foodLine(theme, recap.year, burned, food), [
        theme === "walking"
          ? `${formatInt(burned)} sandwiches burned. Chick-fil-A thanks you for your service.`
          : "",
        theme === "walking" ? "Still not closed on Sundays." : "",
      ]),
    })
  }
}

function stepsSlide(recap: Recap): Slide {
  const steps = recap.steps!
  const miles =
    steps.miles != null && steps.miles >= 0.5 ? formatMiles(steps.miles) : null
  const route = miles ? routeFor(steps.miles!) : null
  const count = formatInt(steps.count)
  return {
    id: "steps",
    theme: "steps",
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
    line: withRoasts(
      miles && route
        ? stepDistanceLine(
            recap.year,
            miles,
            formatInt(route.cityMiles),
            route,
            steps.miles!,
          )
        : `${count} steps in ${recap.year}. The watch kept the tally.`,
      steps.quietest && steps.quietest.steps <= 2000
        ? [
            `${formatInt(steps.quietest.steps)} steps. Your Roomba outworked you.`,
            "Your watch thought it was off your wrist.",
            "That's a trip to the fridge and back. Twice.",
          ]
        : [],
    ),
  }
}

function liftingSlide(recap: Recap): Slide {
  const strength = recap.strength!
  const hours = formatHours(strength.hours)
  return {
    id: "lifting",
    theme: "lifting",
    kicker: "Strength",
    title: `${hours} hours`,
    detail:
      strength.calories > 0
        ? `${formatInt(strength.calories)} kcal`
        : "Time under the bar",
    rows: [],
    line: withRoasts(
      `${hours} hours of strength in ${recap.year}. The bar kept the attendance.`,
      [
        "Cardio is a rumor.",
        "The elephants are not intimidated. Yet.",
        "No elephants were harmed.",
      ],
    ),
  }
}

function habitsSlide(recap: Recap): Slide {
  const { habits } = recap
  const when =
    habits.streakStart && habits.streakStart !== habits.streakEnd
      ? `${shortDate(habits.streakStart)} – ${shortDate(habits.streakEnd)}`
      : shortDate(habits.streakStart)
  const start =
    habits.usualStartHour != null ? formatHour(habits.usualStartHour) : null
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
    line: withRoasts(
      start && habits.usualStartHour != null && habits.usualStartHour >= 19
        ? pick(`${recap.year}:habits:${start}`, [
            `Most of your workouts start after ${start}. The sun had already quit.`,
            `After ${start} is when you actually show up. Daylight was a rumor you ignored.`,
            `Your usual start is ${start}. The streetlights are your warm-up.`,
            `Workouts around ${start}. The day shift never met you.`,
            `You aim at ${start}. Sunrise is a highlight reel you skip.`,
            `${start} is go time. The late show is a workout.`,
          ])
        : `${habits.streak} days in a row${
            when ? `, ${when}` : ""
          }. The chain held.`,
      [
        habits.streak >= 7
          ? `${habits.streak} days in a row. Your couch filed a missing person report.`
          : "",
        habits.usualStartHour != null && habits.usualStartHour >= 20
          ? "Most of your workouts start after 8 PM. Vampire mode activated."
          : "",
        habits.busiestMonth === "January"
          ? "Peaked in January like every New Year's resolution ever."
          : "",
      ],
    ),
  }
}

function sleepSlide(recap: Recap): Slide {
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
    line: withRoasts(
      pick(`${recap.year}:sleep:${days}`, [
        `${days} days with your eyes shut. The pillow outranked every hobby.`,
        `You spent ${days} days asleep. The alarm is still in mediation.`,
        `${days} days gone to sleep. Morning had to start without an introduction.`,
        `Eyes closed for ${days} days. The blanket has more commitment than your inbox.`,
        `${days} days under the covers. Daylight is requesting a meeting.`,
        `You slept ${days} days of ${recap.year}. Wakefulness was the side project.`,
      ]),
      sleepRoasts(sleep.worst),
    ),
  }
}

function heartSlide(recap: Recap): Slide {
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
    line: withRoasts(
      beats
        ? pick(`${recap.year}:heart:${beats}`, [
            `Your heart showed up all year. ${beats} beats, none of them phoned in.`,
            `${beats} beats. Your heart kept every appointment.`,
            `Every day, on the job: ${beats} beats and a perfect attendance record.`,
            `${beats} times, your heart did the work without being asked.`,
            `Count it: ${beats} beats. That is a year of not quitting.`,
            `Your heart put in ${beats} beats, and it never asked for a round of applause.`,
          ])
        : `Your heart's high mark was ${Math.round(heart.maxHr ?? heart.restingHr ?? 0)} bpm.`,
      heart.vo2Start != null &&
        heart.vo2End != null &&
        Math.abs(heart.vo2End - heart.vo2Start) >= 0.5
        ? ["We checked twice. It's real."]
        : [],
    ),
  }
}

function personaSlide(recap: Recap): Slide {
  const names: Record<PersonaKey, string> = {
    iron: "The Iron Addict",
    explorer: "The Explorer",
    weekend: "The Weekend Warrior",
    night: "The Night Owl",
    comeback: "The Comeback Kid",
    sleep: "The Sleep Champion",
    grinder: "The Relentless Grinder",
    steady: "The Steady One",
  }
  return {
    id: "persona",
    theme: "persona",
    kicker: `${recap.year} persona`,
    title: names[recap.persona],
    detail: "",
    rows: [],
    line: personaLine(recap),
  }
}

function shareSlide(recap: Recap, sample: boolean): Slide {
  const rows = [
    recap.running
      ? { label: "Running", value: `${formatMiles(recap.running.miles)} mi` }
      : null,
    recap.steps
      ? { label: "Steps", value: formatInt(recap.steps.count) }
      : null,
    recap.habits.streak > 0
      ? { label: "Streak", value: `${recap.habits.streak} days` }
      : null,
    recap.sleep?.avgScore != null
      ? {
          label: "Sleep score",
          value: String(Math.round(recap.sleep.avgScore)),
        }
      : null,
  ].filter((row): row is { label: string; value: string } => row != null)
  return {
    id: "share",
    theme: "share",
    kicker: String(recap.year),
    title: "Your recap",
    detail: "Share it, or start over with another export.",
    rows,
    line: sample
      ? "This sample year is made up, so you can see the shape before you drop a zip."
      : `This is ${recap.year}, counted from your Garmin export.`,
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
      `Burned ${n} ${food}. The pizzeria should be on the sponsor list for the walking.`,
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

function personaLine(recap: Recap): string {
  const hours = formatHours(recap.totalHours)
  const streak = recap.habits.streak
  const start =
    recap.habits.usualStartHour != null
      ? formatHour(recap.habits.usualStartHour)
      : ""
  const sports = recap.top.length
  const score =
    recap.sleep?.avgScore != null ? Math.round(recap.sleep.avgScore) : null
  switch (recap.persona) {
    case "iron":
      return `${formatHours(recap.strength?.hours ?? 0)} hours of strength. The other sports can take a number.`
    case "explorer":
      return `${sports} sports in ${recap.year}. You kept the rotation.`
    case "weekend":
      return `Saturday and Sunday took the hours. Weekdays heard about it later.`
    case "night":
      return start
        ? `Most of your sessions start around ${start}. The day is a spectator.`
        : `Your sessions start late. The day is a spectator.`
    case "comeback":
      return `The second half of ${recap.year} did the heavy lifting.`
    case "sleep":
      return score != null
        ? `Average sleep score ${score}. You treated sleep like a sport.`
        : `Sleep was the event you actually trained for.`
    case "grinder":
      return streak > 1
        ? `${streak} days straight. Rest days are a myth to you.`
        : `${hours} hours. Rest days are a myth to you.`
    default:
      return `${hours} hours in ${recap.year}. You showed up.`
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
    return `${
      millions >= 10 ? millions.toFixed(0) : millions.toFixed(1)
    } million`
  }
  return formatInt(beats)
}

function withRoasts(line: string, roasts: string[]): string {
  const extra = roasts.filter((roast) => roast && !line.includes(roast))
  return extra.length ? `${line} ${extra.join(" ")}` : line
}

function sleepRoasts(
  worst: NonNullable<Recap["sleep"]>["worst"],
): string[] {
  if (!worst || worst.seconds >= 4 * 3600) {
    return worst && worst.score != null && worst.score < 50
      ? ["Your sleep score looked like a test you didn't study for."]
      : []
  }
  const slept = formatDuration(worst.seconds)
  const hours = Math.max(1, Math.round(worst.seconds / 3600))
  return [
    `${slept} of sleep. Your Body Battery called in sick.`,
    `${hours} hours? Were you guarding the house?`,
    worst.score != null && worst.score < 50
      ? "Your sleep score looked like a test you didn't study for."
      : "",
  ]
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.round((total % 3600) / 60)
  if (hours <= 0) return `${minutes}m`
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`
}

function pick(seed: string, options: string[]): string {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return options[(hash >>> 0) % options.length]
}
