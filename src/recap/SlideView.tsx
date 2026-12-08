import type { Slide } from "./slides"

const SPORT_COLOR: Record<string, string> = {
  running: "#ff4d6a",
  treadmill_running: "#ff4d6a",
  cycling: "#7aa2ff",
  walking: "#3dd68c",
  hiking: "#3dd68c",
  strength: "#d6ff4a",
  yoga: "#c084fc",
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
                <span>{sport.name}</span>
                <strong>{sport.hours} hrs</strong>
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
            <span>Moved</span>
            <strong>{view.hours} hours</strong>
          </div>
          <div className="recap-split">
            <div>
              <span>Elevation climbed</span>
              <strong>{view.elevationFeet ?? "–"}</strong>
              {view.buildings && (
                <>
                  <b>{view.buildings}</b>
                  <em>Empire State Building</em>
                </>
              )}
            </div>
            <div className="is-light">
              <span>Calories burned</span>
              <strong>{view.calories ?? "–"}</strong>
              {view.foodCount && <b>{view.foodCount}</b>}
              <em>{view.foodName}</em>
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
              <p className="recap-sub">
                {view.pounds} · {view.hours} hours
                {view.calories ? ` · ${view.calories}` : ""}
              </p>
              <div className="recap-herd" aria-hidden="true">
                {Array.from({ length: Math.min(80, Math.max(1, Math.round(view.elephants))) }).map((_, index) => (
                  <span key={index} />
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
          <p className="recap-line">{slide.line}</p>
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
              <span>Active</span>
              <strong>{view.activeHours} hours</strong>
            </div>
          )}
          <div className="recap-split">
            {view.best && (
              <div>
                <span>Best day {view.best.date}</span>
                <strong>{view.best.steps}</strong>
                <em>steps</em>
              </div>
            )}
            {view.lowest && (
              <div>
                <span>Lowest day {view.lowest.date}</span>
                <strong>{view.lowest.steps}</strong>
                <em>steps</em>
              </div>
            )}
          </div>
          <div className="recap-split">
            {view.elevationFeet && (
              <div>
                <span>Elevation climbed</span>
                <strong>{view.elevationFeet}</strong>
                {view.buildings && (
                  <>
                    <b>{view.buildings}</b>
                    <em>Empire State Building</em>
                  </>
                )}
              </div>
            )}
            {view.calories && (
              <div className="is-light">
                <span>Calories burned</span>
                <strong>{view.calories}</strong>
                {view.foodCount && <b>{view.foodCount}</b>}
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
          <YearGrid marks={view.calendar} />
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
          {view.rows.map((row) => (
            <div key={row.label} className="recap-gauge">
              <div>
                <span>{row.label}</span>
                <strong>{row.value}</strong>
              </div>
              <Spark points={row.points} />
            </div>
          ))}
          <p className="recap-line">{slide.line}</p>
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
  return (
    <div className={compact ? "recap-cal is-compact" : "recap-cal"}>
      {months.map((label, month) => {
        const days = new Date(year, month + 1, 0).getDate()
        return (
          <div key={label}>
            <span>{label}</span>
            <div>
              {Array.from({ length: days }, (_, index) => {
                const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`
                const sport = byDate.get(date)
                return (
                  <i
                    key={date}
                    style={{ background: sport ? (SPORT_COLOR[sport] ?? SPORT_COLOR.other) : undefined }}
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

function Spark({ points }: { points: (number | null)[] }) {
  const values = points.filter((point): point is number => point != null)
  if (values.length < 2) return <svg className="recap-spark" viewBox="0 0 120 28" />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const coords = values.map((point, index) => {
    const x = (index / (values.length - 1)) * 120
    const y = span === 0 ? 14 : 24 - ((point - min) / span) * 20
    return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`
  })
  return (
    <svg className="recap-spark" viewBox="0 0 120 28">
      <path d={coords.join(" ")} />
    </svg>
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
