import type { CSSProperties } from "react"
import type { Slide } from "./slides"
import type { DayMark } from "./stats"

/** Calendar colors, shared by the streak calendar, its legend and the share card. */
const DAY_COLOR: Record<string, string> = {
  running: "#ff5a1f",
  treadmill_running: "#ff5a1f",
  cycling: "#1e9bff",
  walking: "#22c55e",
  hiking: "#22c55e",
  strength: "#c6ff00",
  yoga: "#b57bff",
  other: "#ffd166",
}

/** Hours strings like "1,284" or "7.5" as a number, for the top-five bars. */
function introHours(hours: string): number {
  const value = parseFloat(hours.replace(/,/g, ""))
  return Number.isFinite(value) ? value : 0
}

export default function SlideView({
  slide,
  onShare,
}: {
  slide: Slide
  onShare: () => void
}) {
  const view = slide.view
  return (
    <article className="rs-slide" aria-live="polite" key={slide.id} data-kind={view.kind}>
      <Backdrop theme={slide.theme} />
      {view.kind === "intro" && (
        <Intro
          year={view.year}
          sports={view.sports}
          line={slide.line}
          totalHours={view.totalHours}
          totalDays={view.totalDays}
        />
      )}
      {view.kind === "sport" && (
        <>
          <p className="rs-kicker">{slide.kicker}</p>
          <h1 className="rs-bignum">
            <Digits text={view.miles} />
          </h1>
          <p className="rs-bigunit">Miles</p>
          {view.city && <Route city={view.city} progress={view.progress} passed={false} />}
          <p className="rs-line">{slide.line}</p>
          <HoursPill label="Moved" hours={view.hours} />
          <div className="rs-tiles">
            <div className="rs-tile">
              <span className="rs-tile-label">Elevation climbed</span>
              <span className="rs-tile-figure">{view.elevationFeet ?? "–"}</span>
              {view.buildings && (
                <span className="rs-tile-count">
                  {view.landmark === "liberty" ? <Liberty /> : <Tower />}
                  <b>{view.buildings}</b>
                </span>
              )}
              <em>{view.landmark === "liberty" ? "Statue of Liberty" : "Empire State Building"}</em>
            </div>
            <div className="rs-tile is-light">
              <span className="rs-tile-label">Calories burned</span>
              <span className="rs-tile-figure">{view.calories ?? "–"}</span>
              {view.foodCount && (
                <span className="rs-tile-count">
                  <FoodIcon name={view.foodName} />
                  <b>{view.foodCount}</b>
                </span>
              )}
              <em>{foodLabel(view.foodName)}</em>
            </div>
          </div>
          {view.foodLine && <p className="rs-line rs-foot">{view.foodLine}</p>}
        </>
      )}
      {view.kind === "lifting" && (
        <>
          <p className="rs-kicker">{slide.kicker}</p>
          {view.elephants != null ? (
            <>
              <h1 className="rs-lift-num">
                <Digits text={formatElephants(view.elephants)} />
              </h1>
              <p className="rs-lift-unit">Elephants</p>
              <p className="rs-lift-sub">
                {view.pounds} · {view.hours} hours
              </p>
              {view.calories ? <p className="rs-lift-sub">Calories burned · {view.calories}</p> : null}
              <div className="rs-herd" aria-hidden="true">
                {Array.from({ length: Math.min(100, Math.max(1, Math.round(view.elephants))) }).map(
                  (_, index, herd) => (
                    <Elephant key={index} light={index === herd.length - 1 && herd.length > 1} />
                  ),
                )}
              </div>
            </>
          ) : (
            <>
              <h1 className="rs-lift-num">
                <Digits text={view.hours} />
              </h1>
              <p className="rs-lift-unit">Hours</p>
              {view.calories && <p className="rs-lift-sub">Calories burned · {view.calories}</p>}
            </>
          )}
          <div className="rs-tape">
            <p>{slide.line}</p>
          </div>
        </>
      )}
      {view.kind === "steps" && (
        <>
          <p className="rs-kicker">All-day steps</p>
          <h1 className="rs-steps-num">
            <Digits text={String(view.miles ?? view.steps)} />
            <br />
            {view.miles ? "Miles" : "Steps"}
          </h1>
          {view.city && <Route city={view.city} progress={view.progress} passed={view.passed} />}
          <p className="rs-line">{slide.line}</p>
          {view.activeHours && <HoursPill label="Active" hours={view.activeHours} />}
          <div className="rs-tiles rs-days">
            {view.best && (
              <div className="rs-tile">
                <span className="rs-tile-label">Best day</span>
                <span className="rs-tile-figure">{view.best.date}</span>
                <b className="rs-day-steps">{view.best.steps}</b>
                <em>steps</em>
              </div>
            )}
            {view.lowest && (
              <div className="rs-tile">
                <span className="rs-tile-label">Lowest day</span>
                <span className="rs-tile-figure">{view.lowest.date}</span>
                <b className="rs-day-steps">{view.lowest.steps}</b>
                <em>steps</em>
              </div>
            )}
          </div>
          <div className="rs-tiles">
            {view.elevationFeet && (
              <div className="rs-tile">
                <span className="rs-tile-label">Elevation climbed</span>
                <span className="rs-tile-figure">{view.elevationFeet}</span>
                {view.buildings && (
                  <span className="rs-tile-count">
                    <Tower />
                    <b>{view.buildings}</b>
                  </span>
                )}
                <em>Empire State Building</em>
              </div>
            )}
            {view.calories && (
              <div className="rs-tile is-light">
                <span className="rs-tile-label">Calories burned</span>
                <span className="rs-tile-figure">{view.calories}</span>
                {view.foodCount && (
                  <span className="rs-tile-count">
                    <FoodIcon name="pizzas" />
                    <b>{view.foodCount}</b>
                  </span>
                )}
                <em>pizza pies</em>
              </div>
            )}
          </div>
          {view.foodLine && <p className="rs-line">{view.foodLine}</p>}
        </>
      )}
      {view.kind === "habits" && (
        <>
          <p className="rs-kicker">Longest streak</p>
          <h1 className="rs-streak">
            <Digits text={String(view.streak)} /> days
          </h1>
          {view.range && <p className="rs-range">{view.range}</p>}
          <div className="rs-calcard">
            <YearGrid marks={view.calendar} />
            <div className="rs-legend">
              <span><i style={{ background: DAY_COLOR.running }} /> Run</span>
              <span><i style={{ background: DAY_COLOR.cycling }} /> Bike</span>
              <span><i style={{ background: DAY_COLOR.strength }} /> Lift</span>
              <span><i style={{ background: DAY_COLOR.walking }} /> Walk</span>
              <span><i style={{ background: DAY_COLOR.yoga }} /> Yoga</span>
            </div>
          </div>
          <div className="rs-stickers">
            {view.stickers.map((sticker, index) => (
              <span key={sticker} className={`rs-sticker is-${index}`}>
                {sticker}
              </span>
            ))}
          </div>
          <p className="rs-line rs-foot">{slide.line}</p>
        </>
      )}
      {view.kind === "sleep" && (
        <>
          <p className="rs-kicker">How you slept</p>
          <h1 className="rs-sleep-num">
            <Digits text={String(view.hours)} /> <small>Hours</small>
          </h1>
          <p className="rs-sleep-sub">Total Time Slept This Year</p>
          <SleepTile
            title="Average sleep"
            score={view.avgScore ?? "–"}
            bed={view.avgBed ?? "–"}
            wake={view.avgWake ?? "–"}
            duration={view.avgNight}
          />
          {view.best && <SleepTile {...view.best} />}
          {view.worst && <SleepTile {...view.worst} />}
          <p className="rs-line rs-foot">You slept {slide.line}</p>
        </>
      )}
      {view.kind === "heart" && (
        <>
          <p className="rs-kicker">Heart</p>
          <p className="rs-estimated">Estimated</p>
          <h1 className="rs-beats">
            <Digits text={String(view.beats ?? "All year")} />
          </h1>
          {view.bpmNote && <p className="rs-bpm">{view.bpmNote}</p>}
          <div className="rs-gauges">
            {view.rows.map((row, index) => (
              <div key={row.label} className="rs-gauge">
                <div className="rs-gauge-top">
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </div>
                <Spark points={row.points} tone={SPARK_TONES[index] ?? SPARK_TONES[0]} />
              </div>
            ))}
            <MonthAxis />
          </div>
          <p className="rs-line">{slide.line}</p>
          <Pulse />
        </>
      )}
      {view.kind === "persona" && (
        <>
          <p className="rs-kicker rs-center">Your {slide.kicker.replace(" persona", "")} persona</p>
          <Ring text={view.ring} stat={view.stat} label={view.label} />
          <h1 className="rs-persona-name">
            <span className="rs-persona-top">{view.nameTop}</span>
            <span className={`rs-persona-big${view.nameBig.length >= 8 ? " is-long" : ""}`}>{view.nameBig}</span>
          </h1>
          <p className="rs-persona-line">{slide.line}</p>
        </>
      )}
      {view.kind === "share" && (
        <>
          <div className="rs-sharehead">
            <h1>{view.year}</h1>
            <p>
              {view.personaTop}
              <strong>{view.personaBig}</strong>
            </p>
          </div>
          <ol className="rs-toplist">
            {view.sports.map((sport, index) => (
              <li key={sport.id}>
                <span className="rs-rank">{index + 1}</span>
                <span className="rs-shareicon" style={{ color: DAY_COLOR[sport.id] ?? DAY_COLOR.other }}>
                  <SportIcon id={sport.id} />
                </span>
                <em>{sport.name}</em>
                <strong>{sport.hours}h</strong>
              </li>
            ))}
          </ol>
          <div className="rs-sharetiles">
            {view.tiles.map((tile) => (
              <div key={tile.label}>
                <strong style={{ color: tile.color }}>{tile.value}</strong>
                <span>{tile.label}</span>
              </div>
            ))}
          </div>
          <YearGrid marks={view.calendar} compact />
          <div className="rs-legend is-compact">
            {view.sports.map((sport) => (
              <span key={sport.id}>
                <i style={{ background: DAY_COLOR[sport.id] ?? DAY_COLOR.other }} />
                {sport.name}
              </span>
            ))}
          </div>
          <button type="button" className="rs-sharebtn" onClick={onShare}>
            Save as video
          </button>
        </>
      )}
    </article>
  )
}

function Route({ city, progress, passed }: { city: string; progress: number; passed: boolean }) {
  return (
    <div className={passed ? "rs-route is-passed" : "rs-route"}>
      <span>NYC</span>
      <span className="rs-route-line">
        {!passed && <i style={{ left: `${Math.round(Math.min(progress, 0.97) * 100)}%` }} />}
      </span>
      <span>{city}</span>
      {passed && <i className="rs-route-end" />}
    </div>
  )
}

function HoursPill({ label, hours }: { label: string; hours: string }) {
  return (
    <div className="rs-hours">
      <Clock />
      <div>
        <span>{label}</span>
        <strong>{hours} hours</strong>
      </div>
    </div>
  )
}

function SleepTile({
  title,
  score,
  bed,
  wake,
  duration,
}: {
  title: string
  score: string
  bed: string
  wake: string
  duration: string
}) {
  const [head, ...rest] = title.split(/ (?=[A-Z][a-z]{2} \d)/)
  return (
    <div className="rs-sleeptile">
      <p>
        {head}
        {rest.length ? <b>{rest.join(" ")}</b> : null}
      </p>
      <div className="rs-sleeprow">
        <span><b>{bed}</b>Bedtime</span>
        <span><b>{wake}</b>Wake-up</span>
        <span><b>{score}</b>Sleep score</span>
      </div>
      <p className="rs-sleeptotal">
        Total Time Slept <b>{duration}</b>
      </p>
    </div>
  )
}

function YearGrid({ marks, compact = false }: { marks: DayMark[]; compact?: boolean }) {
  const byDate = new Map(marks.map((mark) => [mark.date, mark]))
  const year = marks[0] ? Number(marks[0].date.slice(0, 4)) : new Date().getFullYear()
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  return (
    <div className={compact ? "rs-cal is-compact" : "rs-cal"}>
      {months.map((label, month) => {
        const days = new Date(year, month + 1, 0).getDate()
        const cells = weekCells(year, month, days)
        return (
          <div key={label} className="rs-month" style={{ "--m": month } as CSSProperties}>
            <span>{label}</span>
            <div className="rs-monthdays">
              {cells.map((day, index) => {
                if (day == null) return <i key={`${label}-${index}`} className="is-pad" />
                const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                const mark = byDate.get(date)
                return <i key={date} style={dayStyle(mark)} />
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function dayStyle(mark: DayMark | undefined): CSSProperties | undefined {
  if (!mark) return undefined
  const first = DAY_COLOR[mark.sportId] ?? DAY_COLOR.other
  if (!mark.second) return { background: first }
  const second = DAY_COLOR[mark.second] ?? DAY_COLOR.other
  return { background: `linear-gradient(135deg, ${first} 50%, ${second} 50%)` }
}

function weekCells(year: number, month: number, days: number): (number | null)[] {
  const cells: (number | null)[] = Array.from({ length: new Date(year, month, 1).getDay() }, () => null)
  for (let day = 1; day <= days; day++) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

/** Line colors for the heart rows, top to bottom. */
const SPARK_TONES = ["#ff5a6e", "#ffc4cc", "#ffe8ec", "#ff5a6e"]

function Spark({ points, tone }: { points: (number | null)[]; tone: string }) {
  const width = 440
  const values = points.filter((point): point is number => point != null)
  if (values.length < 2) return <svg className="rs-spark" viewBox={`0 0 ${width} 40`} />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const slots = Math.max(points.length - 1, 1)
  const dots: { x: number; y: number; value: number }[] = []
  let d = ""
  let drawing = false
  points.forEach((point, index) => {
    if (point == null) {
      drawing = false
      return
    }
    const x = 2 + (index / slots) * (width - 4)
    const y = span === 0 ? 20 : 34 - ((point - min) / span) * 28
    dots.push({ x, y, value: point })
    d += `${drawing ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`
    drawing = true
  })
  const first = dots[0]
  const last = dots[dots.length - 1]
  return (
    <svg className="rs-spark" viewBox={`0 0 ${width} 40`} style={{ color: tone }}>
      <path d={d} pathLength={1} />
      {first ? <circle cx={first.x} cy={first.y} r="4" /> : null}
      {last && last !== first ? <circle cx={last.x} cy={last.y} r="4" /> : null}
    </svg>
  )
}

function MonthAxis() {
  return (
    <div className="rs-months" aria-hidden="true">
      {"JFMAMJJASOND".split("").map((letter, index) => (
        <span key={index}>{letter}</span>
      ))}
    </div>
  )
}

function Ring({ text, stat, label }: { text: string; stat: string; label: string }) {
  const ring = text.toUpperCase()
  const id = `ring-${label.replace(/\s+/g, "-")}`
  // Start at about eight o'clock and run clockwise once around, spread to fill the circle.
  const r = 146
  const start = (200 * Math.PI) / 180
  const x0 = 170 + r * Math.cos(start)
  const y0 = 170 - r * Math.sin(start)
  const x1 = 170 - r * Math.cos(start)
  const y1 = 170 + r * Math.sin(start)
  const path = `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 1,1 ${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 1,1 ${x0.toFixed(2)},${y0.toFixed(2)}`
  const length = 2 * Math.PI * r - 22
  const arrow = stat.includes("→")
  return (
    <div className="rs-ring">
      <svg viewBox="0 0 340 340" aria-hidden="true">
        <defs>
          <path id={id} d={path} />
        </defs>
        <text className="rs-ring-text">
          <textPath href={`#${id}`} textLength={length} lengthAdjust="spacing">
            {ring}
          </textPath>
        </text>
      </svg>
      <div className="rs-ring-face">
        <strong className={arrow ? "is-arrow" : stat.length >= 5 ? "is-long" : stat.length >= 4 ? "is-mid" : undefined}>
          {arrow
            ? stat.split("→").map((part, index) => (
                <span key={index}>
                  {index > 0 ? <i>→</i> : null}
                  {part.trim()}
                </span>
              ))
            : stat}
        </strong>
        <span>{label}</span>
      </div>
    </div>
  )
}

type IntroSport = { id: string; name: string; hours: string }

function introAccent(id: string) {
  return DAY_COLOR[id] ?? DAY_COLOR.other
}

/** The year-total digits, each its own span so they can roll in one after another. */
function Digits({ text }: { text: string }) {
  return (
    <>
      {[...text].map((char, index) => (
        <i key={index} style={{ "--d": index } as CSSProperties}>
          {char === " " ? "\u00A0" : char}
        </i>
      ))}
    </>
  )
}

type IntroProps = {
  year: number
  sports: IntroSport[]
  line: string
  totalHours: string
  totalDays: string
}

function hookSize(text: string, sizes: [number, number, number]) {
  return text.length <= 3 ? sizes[0] : text.length === 4 ? sizes[1] : sizes[2]
}

/** A giant tilted year with the hours total stuck on as a sticker, a scattered strip list. */
function Intro({ year, sports, line, totalHours, totalDays }: IntroProps) {
  return (
    <div className="rs-introA">
      <div className="rs-introA-bg" aria-hidden="true">
        <i className="rs-introA-orb is-pink" />
        <i className="rs-introA-orb is-orange" />
        <i className="rs-introA-orb is-lime" />
      </div>
      <div className="rs-introA-hero">
        <div className="rs-introA-year" aria-label={String(year)}>
          {year}
        </div>
        <div className="rs-introA-sticker">
          <span className="rs-introA-stickertop">You moved</span>
          <strong style={{ fontSize: hookSize(totalHours, [64, 52, 42]) }}>
            <Digits text={totalHours} />
          </strong>
          <span className="rs-introA-stickerunit">hours</span>
          <em>= {totalDays} days</em>
        </div>
      </div>
      <ul className="rs-introA-list">
        {sports.map((sport, index) => (
          <li
            key={sport.id}
            className={index === 0 ? "rs-introA-row is-first" : "rs-introA-row"}
            style={{ "--accent": introAccent(sport.id), "--i": index, "--tilt": index % 2 ? 1.1 : -1.3, "--shift": index % 2 ? 8 : -2 } as CSSProperties}
          >
            <span className="rs-introA-rank">{index + 1}</span>
            <span className="rs-introA-icon">
              <SportIcon id={sport.id} />
            </span>
            <span className="rs-introA-name">{sport.name}</span>
            <strong className="rs-introA-hrs">
              {sport.hours}
              <small>hrs</small>
            </strong>
          </li>
        ))}
      </ul>
      <p className="rs-introA-roast">{line}</p>
      <i className="rs-grain" aria-hidden="true" />
    </div>
  )
}

function Backdrop({ theme }: { theme: string }) {
  if (theme === "intro") return null
  if (theme === "running") {
    return (
      <div className="rs-bg" aria-hidden="true">
        <i className="rs-streak-line is-a" />
        <i className="rs-streak-line is-b" />
        <i className="rs-streak-line is-c" />
      </div>
    )
  }
  if (theme === "walking") {
    return (
      <div className="rs-bg" aria-hidden="true">
        {["a", "b", "c", "d", "e", "f"].map((key) => (
          <Foot key={key} className={`rs-print is-${key}`} />
        ))}
      </div>
    )
  }
  if (theme === "cycling") {
    return (
      <div className="rs-bg" aria-hidden="true">
        <Wheel />
      </div>
    )
  }
  if (theme === "steps") {
    return (
      <div className="rs-bg" aria-hidden="true">
        <svg className="rs-skyline" viewBox="0 0 504 180" preserveAspectRatio="none">
          <g fill="currentColor">
            <rect x="0" y="120" width="16" height="60" />
            <rect x="16" y="84" width="28" height="96" />
            <rect x="44" y="70" width="22" height="110" />
            <rect x="66" y="100" width="22" height="80" />
            <rect x="88" y="128" width="42" height="52" />
            <rect x="132" y="92" width="26" height="88" />
            <rect x="158" y="108" width="26" height="72" />
            <rect x="184" y="60" width="34" height="120" />
            <rect x="218" y="80" width="22" height="100" />
            <rect x="240" y="78" width="28" height="102" />
            <rect x="268" y="96" width="22" height="84" />
            <rect x="290" y="20" width="36" height="160" />
            <rect x="326" y="86" width="18" height="94" />
            <rect x="344" y="62" width="30" height="118" />
            <rect x="374" y="96" width="20" height="84" />
            <rect x="394" y="64" width="24" height="116" />
            <rect x="418" y="96" width="22" height="84" />
            <rect x="440" y="70" width="20" height="110" />
            <rect x="460" y="104" width="44" height="76" />
          </g>
        </svg>
      </div>
    )
  }
  if (theme === "sleep") {
    return (
      <div className="rs-bg" aria-hidden="true">
        <Moon />
        <Stars />
      </div>
    )
  }
  return <div className="rs-bg" aria-hidden="true" />
}

const STAR_POINTS: [number, number, number][] = [
  [147, 183, 1.6], [196, 129, 1.4], [320, 213, 1.4], [472, 160, 1.2], [229, 269, 1.6], [326, 270, 1.4],
  [244, 276, 1.2], [183, 429, 1.8], [267, 435, 1.4], [145, 352, 1.2], [418, 368, 1.2], [470, 497, 1.4],
  [207, 409, 1.2], [319, 587, 1.4], [72, 615, 1.2], [194, 660, 1.4], [440, 615, 1.2], [120, 706, 1.4],
  [341, 757, 1.2], [470, 718, 1.4], [436, 806, 1.2], [96, 880, 1.2], [430, 863, 1.6], [356, 100, 1.2],
  [452, 274, 1.2], [56, 462, 1.2], [300, 505, 1.2], [40, 760, 1.2], [260, 730, 1.2], [480, 400, 1.2],
]

function Stars() {
  return (
    <svg className="rs-stars" viewBox="0 0 504 896" aria-hidden="true">
      {STAR_POINTS.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />
      ))}
    </svg>
  )
}

function SportIcon({ id }: { id: string }) {
  if (id === "cycling") return <Bike />
  if (id === "walking" || id === "hiking") return <Sole />
  if (id === "strength") return <Dumbbell />
  if (id === "yoga") return <Yoga />
  return <Runner />
}

function Bike() {
  return (
    <svg className="rs-glyph" viewBox="0 0 28 18" aria-hidden="true">
      <circle cx="6" cy="12" r="4.6" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="22" cy="12" r="4.6" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path
        d="M6 12 11 4h7l4 8M11 4l3.6 8H22M9.6 2.4h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Runner() {
  return (
    <svg className="rs-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="15.4" cy="3.4" r="2.2" fill="currentColor" />
      <path
        d="M14 7 10.4 12.4 14 14.4 11.2 21.6M10.4 12.4 6.4 11M13.8 8.2 18.6 10.4M10 15.4 5.6 21"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Dumbbell() {
  return (
    <svg className="rs-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1.2" y="8" width="2.6" height="8" rx="1" fill="currentColor" />
      <rect x="4.2" y="5.5" width="3.4" height="13" rx="1.2" fill="currentColor" />
      <rect x="7.6" y="10.7" width="8.8" height="2.6" rx="0.6" fill="currentColor" />
      <rect x="16.4" y="5.5" width="3.4" height="13" rx="1.2" fill="currentColor" />
      <rect x="20.2" y="8" width="2.6" height="8" rx="1" fill="currentColor" />
    </svg>
  )
}

/** A yoga mat: a tilted roll with a spiral end and the mat lying out flat beside it, in outline. */
function Yoga() {
  return (
    <svg className="rs-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.1 15.6L9.1 4.4A3.7 3.7 0 0 1 15.7 7.9L9.6 19.2" />
        <circle cx="6.35" cy="17.4" r="3.7" />
        <path d="M14.5 10H21L17.3 21.1H6.35" />
        <path d="M7.4 17.6A1.1 1.1 0 1 1 6.3 16.4" />
      </g>
    </svg>
  )
}

function Sole() {
  return (
    <svg className="rs-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M2.4 15.6V9.8C2.4 8.4 3.3 7.4 4.7 7.4H7.3C7.9 9.3 9.3 10.3 11 10L12.8 7.9C15.3 9.6 18.3 10.9 20.9 12.1 22.1 12.7 22.6 13.9 22.6 15.6ZM12.9 10.8 14.2 9.6 15 10.2 13.7 11.4ZM15.4 11.9 16.7 10.7 17.5 11.3 16.2 12.5Z"
      />
      <rect x="1.8" y="16.6" width="21.4" height="3.2" rx="1.3" fill="currentColor" />
    </svg>
  )
}

function Foot({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 32" aria-hidden="true">
      <ellipse cx="11" cy="20" rx="7" ry="10" fill="currentColor" transform="rotate(-12 11 20)" />
      <circle cx="6.4" cy="6.4" r="2.2" fill="currentColor" />
      <circle cx="10.6" cy="4" r="2.4" fill="currentColor" />
      <circle cx="15" cy="4.6" r="2.1" fill="currentColor" />
      <circle cx="18.4" cy="7.4" r="1.8" fill="currentColor" />
    </svg>
  )
}

function Wheel() {
  const spokes = Array.from({ length: 16 }, (_, index) => {
    const angle = (index / 16) * Math.PI * 2
    return { x: 200 + Math.cos(angle) * 190, y: 200 + Math.sin(angle) * 190 }
  })
  return (
    <svg className="rs-wheel" viewBox="0 0 400 400" aria-hidden="true">
      <circle cx="200" cy="200" r="190" fill="none" stroke="currentColor" strokeWidth="14" />
      <circle cx="200" cy="200" r="16" fill="none" stroke="currentColor" strokeWidth="6" />
      {spokes.map((spoke) => (
        <line key={`${spoke.x}-${spoke.y}`} x1="200" y1="200" x2={spoke.x} y2={spoke.y} stroke="currentColor" strokeWidth="3" />
      ))}
    </svg>
  )
}

function Clock() {
  return (
    <svg className="rs-clock" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" strokeWidth="5" />
      <path d="M32 16v17l10 6" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Tower() {
  return (
    <svg className="rs-mark" viewBox="0 0 26 74" aria-hidden="true">
      <rect x="12.4" y="0" width="1.2" height="9" fill="currentColor" />
      <path fill="currentColor" d="M11 9h4l1 7h-6z" />
      <rect x="9" y="16" width="8" height="6" fill="currentColor" />
      <rect x="7" y="22" width="12" height="8" fill="currentColor" />
      <rect x="5" y="30" width="16" height="10" fill="currentColor" />
      <rect x="3" y="40" width="20" height="14" fill="currentColor" />
      <rect x="0" y="54" width="26" height="20" fill="currentColor" />
    </svg>
  )
}

function Liberty() {
  return (
    <svg className="rs-mark" viewBox="0 0 25 71" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16 21L16 23L15 23L15 27L16 27L16 35L17 35L17 41L19 41L19 42L20 42L20 47L21 47L21 53L22 53L22 57L25 57L25 61L22 61L22 71L3 71L3 61L0 61L0 57L1 57L1 53L2 53L2 42L3 42L3 41L4 41L4 35L5 35L5 22L8 22L8 20L7 20L7 16L5 16L5 15L6 15L6 9L7 9L7 13L8 13L8 14L9 14L9 9L10 9L10 12L11 12L11 14L12 14L12 10L13 10L13 12L14 12L14 14L15 14L15 13L17 13L17 11L18 11L18 9L19 9L19 1L20 1L20 0L21 0L21 2L22 2L22 3L21 3L21 7L20 7L20 9L22 9L22 10L21 10L21 12L20 12L20 14L19 14L19 16L18 16L18 18L17 18L17 20L16 20Z"
      />
    </svg>
  )
}

function FoodIcon({ name }: { name: string }) {
  if (name === "cans") {
    return (
      <svg className="rs-food is-can" viewBox="0 0 32 52" aria-hidden="true">
        <rect x="3" y="4" width="26" height="44" rx="5" fill="#e3121b" />
        <ellipse cx="16" cy="5" rx="12" ry="3.4" fill="#c9c9c9" />
        <path d="M3 22c8-6 18 4 26-2v7c-8 6-18-4-26 2z" fill="#fff" />
        <ellipse cx="16" cy="47.5" rx="12" ry="3" fill="#b30d14" />
      </svg>
    )
  }
  if (name === "slices") {
    return (
      <svg className="rs-food" viewBox="0 0 60 60" aria-hidden="true">
        <path d="M4 8c16-6 36-6 52 0L30 56z" fill="#ffcf33" />
        <path d="M4 8c16-6 36-6 52 0l-2 5C38 8 22 8 6 13z" fill="#d9882b" />
      </svg>
    )
  }
  return (
    <svg className="rs-food" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="rs-cheese">
          <stop offset="0" stopColor="#ffe9a6" />
          <stop offset="1" stopColor="#f2b544" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="31" fill="#c47b28" />
      <circle cx="32" cy="32" r="25.5" fill="url(#rs-cheese)" />
      <path
        d="M32 7v50M7 32h50M14 14l36 36M50 14 14 50"
        stroke="#e39a3c"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function Elephant({ light }: { light: boolean }) {
  return (
    <svg className={light ? "rs-elephant is-light" : "rs-elephant"} viewBox="0 0 33 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 0H16L17 1H19L22 2L23 1H28L30 3V4L31 5V9L32 10V20L31 21V22H30V20L31 19V11L30 10L29 11H28L27 12H24L20 16V23H17V18L16 17H8L7 16H6L5 17V23H2V13L0 11V6L2 4V3H3L4 2H5L6 1H7Z"
      />
    </svg>
  )
}

function Moon() {
  return (
    <svg className="rs-moon" viewBox="0 0 80 80" aria-hidden="true">
      <path fill="#ffd95a" d="M52 4a36 36 0 1 0 24 58A40 40 0 0 1 52 4z" />
    </svg>
  )
}

function Pulse() {
  return (
    <svg className="rs-pulse" viewBox="0 0 380 110" aria-hidden="true">
      <path
        d="M0 55h52L72 8l20 100 22-56h50L182 6l30 100 24-74 20 23h124"
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function foodLabel(name: string): string {
  if (name === "pizzas") return "pizza pies"
  if (name === "cans") return "classic Coke cans"
  if (name === "slices") return "cheese pizza slices"
  return name
}

function formatElephants(value: number): string {
  if (value >= 10) return Math.round(value).toLocaleString("en-US")
  return (Math.round(value * 10) / 10).toLocaleString("en-US")
}
