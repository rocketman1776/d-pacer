import type { Slide } from "./slides"

const SPORT_COLOR: Record<string, string> = {
  running: "#ff4d2e",
  treadmill_running: "#ff4d2e",
  cycling: "#3b82f6",
  walking: "#22c55e",
  hiking: "#22c55e",
  strength: "#c6ff3a",
  yoga: "#a855f7",
  other: "#ffd166",
}

const HABIT_COLOR: Record<string, string> = {
  running: "#ff5a1f",
  treadmill_running: "#ff5a1f",
  cycling: "#1e9bff",
  walking: "#22c55e",
  hiking: "#22c55e",
  strength: "#c6ff00",
  yoga: "#b57bff",
  other: "#ffd166",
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
    <article className={`recap-story theme-${slide.theme}`} aria-live="polite">
      <Backdrop theme={slide.theme} />
      {view.kind === "intro" && (
        <>
          <h1 className="recap-display">
            Top {Math.max(view.sports.length, 1)}
            <br />
            Activities
            <br />
            of {view.year}
          </h1>
          <ul className="recap-pills">
            {view.sports.map((sport) => (
              <li key={sport.id} style={{ background: pillBackground(sport.id), color: pillInk(sport.id) }}>
                <span className="recap-pill-name">
                  <SportIcon id={sport.id} />
                  {sport.name}
                </span>
                <strong>{sport.hours} <small>hrs</small></strong>
              </li>
            ))}
          </ul>
          <p className="recap-roastbox">{slide.line}</p>
        </>
      )}
      {view.kind === "sport" && (
        <>
          <p className="recap-kicker">{slide.kicker}</p>
          <h1 className="recap-display recap-miles">{view.miles}</h1>
          <p className="recap-unit">miles</p>
          {view.city && (
            <div className="recap-route">
              <span>NYC</span>
              <span className="recap-route-line">
                <i style={{ left: `${Math.round(view.progress * 100)}%` }} />
              </span>
              <span>{view.city}</span>
            </div>
          )}
          <p className="recap-line">{slide.line}</p>
          <div className="recap-hours">
            <Clock />
            <div>
              <span>Moved</span>
              <strong>{view.hours} hours</strong>
            </div>
          </div>
          <div className="recap-split">
            <div>
              <span>Elevation climbed</span>
              <Figure value={view.elevationFeet ?? "–"} />
              {view.buildings && (
                <span className="recap-statrow">
                  {view.landmark === "liberty" ? <Liberty /> : <Tower />}
                  <b>{view.buildings}</b>
                </span>
              )}
              <em>{view.landmark === "liberty" ? "Statue of Liberty" : "Empire State Building"}</em>
            </div>
            <div className="is-light">
              <span>Calories burned</span>
              <Figure value={view.calories ?? "–"} />
              {view.foodCount && (
                <span className="recap-statrow">
                  <FoodIcon name={view.foodName} />
                  <b>{view.foodCount}</b>
                </span>
              )}
              <em>{foodLabel(view.foodName)}</em>
            </div>
          </div>
          {view.foodLine && <p className="recap-line">{view.foodLine}</p>}
        </>
      )}
      {view.kind === "lifting" && (
        <>
          <p className="recap-kicker">{slide.kicker}</p>
          {view.elephants != null ? (
            <>
              <h1 className="recap-display recap-lime">{formatElephants(view.elephants)}</h1>
              <p className="recap-unit">elephants</p>
              <p className="recap-sub">{view.pounds} · {view.hours} hours</p>
              {view.calories ? <p className="recap-sub">Calories burned · {view.calories}</p> : null}
              <div className="recap-herd" aria-hidden="true">
                {Array.from({ length: Math.min(80, Math.max(1, Math.round(view.elephants))) }).map((_, index, herd) => (
                  <Elephant key={index} light={index === herd.length - 1 && herd.length > 1} />
                ))}
              </div>
            </>
          ) : (
            <>
              <h1 className="recap-display recap-lime">{view.hours}</h1>
              <p className="recap-unit">hours</p>
              {view.calories && <p className="recap-sub">{view.calories}</p>}
            </>
          )}
          <p className="recap-line recap-tape-line">{slide.line}</p>
        </>
      )}
      {view.kind === "steps" && (
        <>
          <p className="recap-kicker">All-day steps</p>
          <h1 className="recap-display recap-miles">{view.miles ?? view.steps}</h1>
          <p className="recap-unit">{view.miles ? "miles" : "steps"}</p>
          {view.city && (
            <div className="recap-route">
              <span>NYC</span>
              <span className="recap-route-line">
                <i style={{ left: `${Math.round(view.progress * 100)}%` }} />
              </span>
              <span>{view.city}</span>
            </div>
          )}
          <p className="recap-line">{slide.line}</p>
          {view.activeHours && (
            <div className="recap-hours">
              <Clock />
              <div>
                <span>Active</span>
                <strong>{view.activeHours} hours</strong>
              </div>
            </div>
          )}
          <div className="recap-split recap-days">
            {view.best && (
              <div className="recap-day">
                <span>Best day</span>
                <b className="recap-daydate">{view.best.date}</b>
                <strong>{view.best.steps}</strong>
                <em>steps</em>
              </div>
            )}
            {view.lowest && (
              <div className="recap-day">
                <span>Lowest day</span>
                <b className="recap-daydate">{view.lowest.date}</b>
                <strong>{view.lowest.steps}</strong>
                <em>steps</em>
              </div>
            )}
          </div>
          <div className="recap-split">
            {view.elevationFeet && (
              <div>
                <span>Elevation climbed</span>
                <Figure value={view.elevationFeet} />
                {view.buildings && (
                  <span className="recap-statrow">
                    <Tower />
                    <b>{view.buildings}</b>
                  </span>
                )}
                <em>Empire State Building</em>
              </div>
            )}
            {view.calories && (
              <div className="is-light">
                <span>Calories burned</span>
                <Figure value={view.calories} />
                {view.foodCount && (
                  <span className="recap-statrow">
                    <FoodIcon name="pizzas" />
                    <b>{view.foodCount}</b>
                  </span>
                )}
                <em>pizza pies</em>
              </div>
            )}
          </div>
          {view.foodLine && <p className="recap-line">{view.foodLine}</p>}
        </>
      )}
      {view.kind === "habits" && (
        <>
          <p className="recap-kicker">Longest streak</p>
          <h1 className="recap-display">{view.streak} days</h1>
          {view.range && <p className="recap-sub">{view.range}</p>}
          <div className="recap-calcard">
            <YearGrid marks={view.calendar} />
            <div className="recap-legend">
              <span><i style={{ background: HABIT_COLOR.running }} /> Run</span>
              <span><i style={{ background: HABIT_COLOR.cycling }} /> Bike</span>
              <span><i style={{ background: HABIT_COLOR.strength }} /> Lift</span>
              <span><i style={{ background: HABIT_COLOR.walking }} /> Walk</span>
              <span><i style={{ background: HABIT_COLOR.yoga }} /> Yoga</span>
            </div>
          </div>
          <div className="recap-stickers">
            {view.stickers.map((sticker) => (
              <span key={sticker}>{sticker}</span>
            ))}
          </div>
          <p className="recap-line">{slide.line}</p>
        </>
      )}
      {view.kind === "sleep" && (
        <>
          <p className="recap-kicker">How you slept</p>
          <Moon />
          <h1 className="recap-display">
            {view.hours} <small>hrs</small>
          </h1>
          <p className="recap-sub">total time slept this year</p>
          <SleepTile
            title="Average sleep"
            score={view.avgScore ?? "–"}
            bed={view.avgBed ?? "–"}
            wake={view.avgWake ?? "–"}
            duration={view.avgNight}
          />
          {view.best && <SleepTile {...view.best} />}
          {view.worst && <SleepTile {...view.worst} />}
          <p className="recap-line">{slide.line}</p>
        </>
      )}
      {view.kind === "heart" && (
        <>
          <p className="recap-kicker">Heart</p>
          <p className="recap-estimated">Estimated</p>
          <h1 className="recap-display recap-heart-title">{view.beats ?? "Heart"}</h1>
          {view.bpmNote && <p className="recap-sub">{view.bpmNote}</p>}
          {view.rows.map((row, index) => (
            <div key={row.label} className="recap-gauge">
              <div className="recap-gauge-top">
                <span>{row.label}</span>
                <strong>{row.value}</strong>
              </div>
              <Spark points={row.points} />
              {index === view.rows.length - 1 ? <MonthAxis /> : null}
            </div>
          ))}
          <p className="recap-line">{slide.line}</p>
          <Pulse />
        </>
      )}
      {view.kind === "persona" && (
        <>
          <p className="recap-kicker">Your {slide.kicker.replace(" persona", "")} persona</p>
          <Ring text={view.ring} stat={view.stat} statSize={view.statSize} label={view.label} />
          <p className="recap-personatop">{view.nameTop}</p>
          <h1 className="recap-display">{view.nameBig}</h1>
          <p className="recap-line recap-persona-line">{slide.line}</p>
        </>
      )}
      {view.kind === "share" && (
        <>
          <div className="recap-sharehead">
            <h1 className="recap-display">{view.year}</h1>
            <p>
              {view.personaTop}
              <strong>{view.personaBig}</strong>
            </p>
          </div>
          <ol className="recap-toplist">
            {view.sports.map((sport, index) => (
              <li key={sport.id}>
                <span>{index + 1}</span>
                <i style={{ background: SPORT_COLOR[sport.id] ?? SPORT_COLOR.other }} />
                <em>{sport.name}</em>
                <strong>{sport.hours}h</strong>
              </li>
            ))}
          </ol>
          <div className="recap-sharetile">
            {view.tiles.map((tile) => (
              <div key={tile.label}>
                <strong style={{ color: tile.color }}>{tile.value}</strong>
                <span>{tile.label}</span>
              </div>
            ))}
          </div>
          <YearGrid marks={view.calendar} compact />
          {view.sample && <p className="recap-line">{slide.line}</p>}
          {!view.sample && <p className="recap-sub">{slide.line}</p>}
          <button type="button" className="recap-sharebtn" onClick={onShare}>
            Share to story
          </button>
        </>
      )}
    </article>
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
  return (
    <div className="recap-sleeptile">
      <p>{title}</p>
      <div>
        <span><b>{score}</b> Sleep score</span>
        <span><b>{bed}</b> Bedtime</span>
        <span><b>{wake}</b> Wake-up</span>
      </div>
      <em>total time slept {duration}</em>
    </div>
  )
}

function YearGrid({
  marks,
  compact = false,
}: {
  marks: { date: string; sportId: string }[]
  compact?: boolean
}) {
  const byDate = new Map(marks.map((mark) => [mark.date, mark.sportId]))
  const year = marks[0] ? Number(marks[0].date.slice(0, 4)) : new Date().getFullYear()
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const palette = compact ? SPORT_COLOR : HABIT_COLOR
  return (
    <div className={compact ? "recap-cal is-compact" : "recap-cal"}>
      {months.map((label, month) => {
        const days = new Date(year, month + 1, 0).getDate()
        const cells: (number | null)[] = compact
          ? Array.from({ length: days }, (_, index) => index + 1)
          : weekCells(year, month, days)
        return (
          <div key={label}>
            <span>{label}</span>
            <div className={compact ? undefined : "recap-monthdays"}>
              {cells.map((day, index) => {
                if (day == null) return <i key={`${label}-${index}`} className="is-pad" />
                const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                const sport = byDate.get(date)
                return (
                  <i
                    key={date}
                    style={{ background: sport ? (palette[sport] ?? palette.other) : undefined }}
                  />
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function weekCells(year: number, month: number, days: number): (number | null)[] {
  const cells: (number | null)[] = Array.from({ length: new Date(year, month, 1).getDay() }, () => null)
  for (let day = 1; day <= days; day++) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function Spark({ points }: { points: (number | null)[] }) {
  const values = points.filter((point): point is number => point != null)
  if (values.length < 2) return <svg className="recap-spark" viewBox="0 0 120 28" />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const slots = Math.max(points.length - 1, 1)
  const dots: { x: number; y: number }[] = []
  let d = ""
  let drawing = false
  points.forEach((point, index) => {
    if (point == null) {
      drawing = false
      return
    }
    const x = (index / slots) * 120
    const y = span === 0 ? 14 : 24 - ((point - min) / span) * 20
    dots.push({ x, y })
    d += `${drawing ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`
    drawing = true
  })
  const first = dots[0]
  const last = dots[dots.length - 1]
  return (
    <svg className="recap-spark" viewBox="0 0 120 28">
      <path d={d} />
      {first ? <circle cx={first.x} cy={first.y} r="1.8" /> : null}
      {last && first && last !== first ? <circle cx={last.x} cy={last.y} r="1.8" /> : null}
    </svg>
  )
}

function MonthAxis() {
  return (
    <div className="recap-months" aria-hidden="true">
      {"JFMAMJJASOND".split("").map((letter, index) => (
        <span key={index}>{letter}</span>
      ))}
    </div>
  )
}

function Ring({
  text,
  stat,
  statSize,
  label,
}: {
  text: string
  stat: string
  statSize: number
  label: string
}) {
  const ring = text.toUpperCase()
  const id = `ring-${label.replace(/\s+/g, "-")}`
  return (
    <div className="recap-ring">
      <svg viewBox="0 0 170 170">
        <defs>
          <path id={id} d="M85,85 m-70,0 a70,70 0 1,1 140,0 a70,70 0 1,1 -140,0" />
        </defs>
        <text fill="#fff" fontSize="11" fontWeight="800">
          <textPath href={`#${id}`}>{ring}</textPath>
        </text>
      </svg>
      <div>
        <strong style={{ fontSize: statSize }}>{stat}</strong>
        <span>{label}</span>
      </div>
    </div>
  )
}

function Backdrop({ theme }: { theme: string }) {
  if (theme === "walking") {
    return (
      <div className="recap-bg" aria-hidden="true">
        <Foot className="recap-print is-a" />
        <Foot className="recap-print is-b" />
        <Foot className="recap-print is-c" />
        <Foot className="recap-print is-d" />
        <Foot className="recap-print is-e" />
        <Foot className="recap-print is-f" />
      </div>
    )
  }
  if (theme === "cycling") {
    return (
      <div className="recap-bg" aria-hidden="true">
        <Wheel />
      </div>
    )
  }
  if (theme === "steps") {
    return (
      <div className="recap-bg" aria-hidden="true">
        <svg className="recap-skyline-svg" viewBox="0 0 504 180" preserveAspectRatio="xMidYMax slice">
          <g fill="currentColor">
            <rect x="44" y="85" width="44" height="95" />
            <rect x="132" y="102" width="26" height="78" />
            <rect x="176" y="72" width="40" height="108" />
            <rect x="220" y="64" width="24" height="116" />
            <rect x="244" y="82" width="26" height="98" />
            <rect x="270" y="94" width="16" height="86" />
            <rect x="286" y="64" width="12" height="116" />
            <rect x="298" y="16" width="34" height="164" />
            <rect x="332" y="86" width="14" height="94" />
            <rect x="346" y="120" width="14" height="60" />
            <rect x="360" y="126" width="14" height="54" />
            <rect x="376" y="64" width="20" height="116" />
            <rect x="398" y="71" width="18" height="109" />
            <rect x="418" y="71" width="66" height="109" />
          </g>
        </svg>
      </div>
    )
  }
  return <div className="recap-bg" aria-hidden="true" />
}

function SportIcon({ id }: { id: string }) {
  if (id === "cycling") return <Bike />
  if (id === "walking" || id === "hiking") return <Foot className="recap-glyph" />
  if (id === "strength") return <Dumbbell />
  if (id === "yoga") return <Yoga />
  return <Runner />
}

function Bike() {
  return (
    <svg className="recap-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5.5" cy="16.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="18.5" cy="16.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M5.5 16.5 10.2 7.2h4.6L18.5 16.5M10.2 7.2 14.6 16.5M8.4 7.2h4.2M14.2 5.2l2.4 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Runner() {
  return (
    <svg className="recap-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="14.6" cy="3.8" r="2.1" fill="currentColor" />
      <path
        d="M13.6 6.4 10.2 11.2 13.2 12.8 10.4 20M10.2 11.2 6.6 9.6M13.4 12.2 18.2 9.2M14 13.4 17.6 20"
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
    <svg className="recap-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="6.5" width="4.2" height="11" rx="1" fill="currentColor" />
      <rect x="5.2" y="8.5" width="2.3" height="7" fill="currentColor" />
      <rect x="7.5" y="10.6" width="9" height="2.8" rx="0.6" fill="currentColor" />
      <rect x="16.5" y="8.5" width="2.3" height="7" fill="currentColor" />
      <rect x="18.8" y="6.5" width="4.2" height="11" rx="1" fill="currentColor" />
    </svg>
  )
}

function Yoga() {
  return (
    <svg className="recap-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="4.2" r="1.7" fill="currentColor" />
      <path
        d="M12 6.2v6.2M12 8.4 7.2 4.8M12 8.4 16.8 4.8M12 12.4 8.4 19.2M12 12.4 15.6 19.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Foot({ className }: { className?: string }) {
  return (
    <svg className={className ?? "recap-glyph"} viewBox="0 0 24 24" aria-hidden="true">
      <ellipse cx="10.2" cy="15.2" rx="5.2" ry="6.2" fill="currentColor" transform="rotate(-22 10.2 15.2)" />
      <circle cx="4.8" cy="8.2" r="2.15" fill="currentColor" />
      <circle cx="8.6" cy="5.2" r="2.25" fill="currentColor" />
      <circle cx="13" cy="5.4" r="2.05" fill="currentColor" />
      <circle cx="16.6" cy="8.4" r="1.75" fill="currentColor" />
    </svg>
  )
}

function Wheel() {
  const spokes = Array.from({ length: 8 }, (_, index) => {
    const angle = (index / 8) * Math.PI * 2
    return {
      x: 100 + Math.cos(angle) * 78,
      y: 100 + Math.sin(angle) * 78,
    }
  })
  return (
    <svg className="recap-wheel-svg" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" strokeWidth="10" />
      <circle cx="100" cy="100" r="12" fill="none" stroke="currentColor" strokeWidth="6" />
      {spokes.map((spoke) => (
        <line key={`${spoke.x}-${spoke.y}`} x1="100" y1="100" x2={spoke.x} y2={spoke.y} stroke="currentColor" strokeWidth="3" />
      ))}
    </svg>
  )
}

function Clock() {
  return (
    <svg className="recap-clock" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="13" fill="#2a1208" stroke="currentColor" strokeWidth="2.6" />
      <path d="M18 9.5v8.5l5.5 3.2" fill="none" stroke="#fff6ea" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Figure({ value }: { value: string }) {
  const parts = value.trim().split(/\s+/)
  if (parts.length < 2) return <strong>{value}</strong>
  const unit = parts.pop()
  return (
    <span className="recap-figure">
      <strong>{parts.join(" ")}</strong>
      <span className="recap-figure-unit">{unit}</span>
    </span>
  )
}

function Tower() {
  return (
    <svg className="recap-mark" viewBox="0 0 40 56" aria-hidden="true">
      <rect x="19" y="0" width="2" height="7" fill="currentColor" />
      <path fill="currentColor" d="M17 7h6l-1 5h-4z" />
      <rect x="16" y="12" width="8" height="4" fill="currentColor" />
      <rect x="14" y="16" width="12" height="5" fill="currentColor" />
      <rect x="12" y="21" width="16" height="6" fill="currentColor" />
      <rect x="9" y="27" width="22" height="16" fill="currentColor" />
      <rect x="6" y="43" width="28" height="4" fill="currentColor" />
      <rect x="4" y="47" width="32" height="5" fill="currentColor" />
    </svg>
  )
}

function Liberty() {
  return (
    <svg className="recap-mark recap-liberty" viewBox="0 0 25 71" aria-hidden="true">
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
      <svg className="recap-food" viewBox="0 0 32 48" aria-hidden="true">
        <ellipse cx="16" cy="8" rx="9" ry="3.2" fill="#ff4d3a" />
        <path d="M7 8h18v30c0 2.4-4 4.2-9 4.2S7 40.4 7 38V8z" fill="#e10600" />
        <rect x="7" y="18" width="18" height="9" fill="#fff" />
        <ellipse cx="16" cy="38" rx="9" ry="3.2" fill="#b00000" />
      </svg>
    )
  }
  if (name === "slices") {
    return (
      <svg className="recap-food" viewBox="0 0 40 40" aria-hidden="true">
        <path d="M20 3 37 32c-5 5-24 5-34 0L20 3z" fill="#f6c445" />
        <path d="M20 11 33 31c-4 3.4-18 3.4-26 0L20 11z" fill="#f0a020" />
        <path d="M6 31.5c4.6 4 23.4 4 28 0" fill="none" stroke="#e39b12" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg className="recap-food recap-pie" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="#c47a22" />
      <circle cx="32" cy="32" r="22" fill="#f6d35b" />
      <path d="M32 10v44M10 32h44M16.4 16.4l31.2 31.2M47.6 16.4 16.4 47.6" stroke="#c47a22" strokeWidth="2.6" />
      <circle cx="32" cy="32" r="2.4" fill="#c47a22" />
    </svg>
  )
}

function Elephant({ light }: { light: boolean }) {
  return (
    <svg className={light ? "recap-elephant is-light" : "recap-elephant"} viewBox="0 0 33 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 0H16L17 1H19L22 2L23 1H28L30 3V4L31 5V9L32 10V20L31 21V22H30V20L31 19V11L30 10L29 11H28L27 12H24L20 16V23H17V18L16 17H8L7 16H6L5 17V23H2V13L0 11V6L2 4V3H3L4 2H5L6 1H7Z"
      />
    </svg>
  )
}

function Moon() {
  return (
    <svg className="recap-moon" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#ffe14a" d="M28 6a16 16 0 1 0 14 24A18 18 0 0 1 28 6z" />
    </svg>
  )
}

function Pulse() {
  return (
    <svg className="recap-pulse" viewBox="0 0 280 48" aria-hidden="true">
      <path d="M0 24h40l12-16 16 32 12-16h28l10-14 14 28 10-14h138" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  )
}

function foodLabel(name: string): string {
  if (name === "pizzas") return "pizza pies"
  if (name === "cans") return "classic Coke cans"
  if (name === "slices") return "cheese pizza slices"
  return name
}

function pillBackground(id: string): string {
  if (id === "running") return "linear-gradient(90deg,#5b4dff,#7c5cff)"
  if (id === "cycling") return "#24143f"
  if (id === "strength") return "#f4f0ff"
  if (id === "walking") return "#2a0848"
  if (id === "yoga") return "linear-gradient(90deg,#7c5cff,#c084fc)"
  return "#ffffff"
}

function pillInk(id: string): string {
  if (id === "strength") return "#24143f"
  if (id === "walking") return "#ff4d9a"
  return "#fff"
}

function formatElephants(value: number): string {
  if (value >= 10) return Math.round(value).toLocaleString("en-US")
  return (Math.round(value * 10) / 10).toLocaleString("en-US")
}
