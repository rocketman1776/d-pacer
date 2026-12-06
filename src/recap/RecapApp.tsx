import { useEffect, useState } from "react"
import { ingestJson } from "./parseExport"
import { jsonFilesFromZip } from "./readZip"
import { sampleExport } from "./sample"
import { buildSlides, type Slide } from "./slides"
import { buildRecap } from "./stats"
import { emptyExport } from "./types"

export default function RecapApp() {
  const [phase, setPhase] = useState<"pick" | "reading" | "play" | "error">(
    "pick",
  )
  const [message, setMessage] = useState("")
  const [sample, setSample] = useState(false)
  const [slides, setSlides] = useState<Slide[]>([])
  const [index, setIndex] = useState(0)
  const [shareNote, setShareNote] = useState("")

  const slide = slides[index]

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (phase !== "play") return
      if (event.key === "ArrowRight" || event.key === " ") {
        event.preventDefault()
        setIndex((current) => Math.min(slides.length - 1, current + 1))
      }
      if (event.key === "ArrowLeft")
        setIndex((current) => Math.max(0, current - 1))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [phase, slides.length])

  const open = (next: Slide[], isSample: boolean) => {
    setSlides(next)
    setIndex(0)
    setSample(isSample)
    setShareNote("")
    setPhase("play")
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setPhase("reading")
    setMessage("")
    try {
      const jsonFiles = await jsonFilesFromZip(file)
      const data = emptyExport()
      for (const entry of jsonFiles) ingestJson(entry.text, data)
      const recap = buildRecap(data)
      if (!recap) {
        setMessage(
          "That zip didn't include activities, daily steps, or sleep we can read. Export your data from Garmin Connect, then drop that zip here.",
        )
        setPhase("error")
        return
      }
      open(buildSlides(recap), false)
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Could not read that file.",
      )
      setPhase("error")
    }
  }

  const share = async () => {
    const text = slides
      .map((item) => `${item.kicker}: ${item.title}. ${item.line}`)
      .join("\n")
    try {
      if (navigator.share) {
        await navigator.share({ title: "My Garmin recap", text })
        return
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
    }
    try {
      await navigator.clipboard.writeText(text)
      setShareNote("Copied.")
    } catch {
      setShareNote("Copy the screen. Sharing isn't available in this browser.")
    }
  }

  if (phase === "play" && slide) {
    return (
      <main className={`recap-root theme-${slide.theme}`}>
        <div className="recap-progress" aria-hidden="true">
          {slides.map((item, itemIndex) => (
            <span key={item.id} className={itemIndex <= index ? "is-on" : ""} />
          ))}
        </div>
        {sample && <p className="recap-sample">Sample year, not your data</p>}
        <article className="recap-slide" aria-live="polite">
          <p className="recap-kicker">{slide.kicker}</p>
          <h1>{slide.title}</h1>
          {slide.detail ? <p className="recap-detail">{slide.detail}</p> : null}
          {slide.rows.length > 0 && (
            <ul className="recap-rows">
              {slide.rows.map((row) => (
                <li key={row.label}>
                  <span>{row.label}</span>
                  <strong>{row.value}</strong>
                </li>
              ))}
            </ul>
          )}
          <p className="recap-line">{slide.line}</p>
        </article>
        <div className="recap-nav">
          <button
            type="button"
            onClick={() => setIndex((current) => Math.max(0, current - 1))}
            disabled={index === 0}
          >
            Back
          </button>
          {index < slides.length - 1 ? (
            <button
              type="button"
              onClick={() => setIndex((current) => current + 1)}
            >
              Next
            </button>
          ) : (
            <button type="button" onClick={() => void share()}>
              Share
            </button>
          )}
          <button
            type="button"
            className="recap-text"
            onClick={() => setPhase("pick")}
          >
            Start over
          </button>
        </div>
        {shareNote ? <p className="recap-note">{shareNote}</p> : null}
        <button
          type="button"
          className="recap-hit recap-hit-back"
          aria-label="Previous slide"
          onClick={() => setIndex((current) => Math.max(0, current - 1))}
        />
        <button
          type="button"
          className="recap-hit recap-hit-next"
          aria-label="Next slide"
          onClick={() =>
            setIndex((current) => Math.min(slides.length - 1, current + 1))
          }
        />
      </main>
    )
  }

  return (
    <main className="recap-root theme-intro">
      <form
        className="recap-upload"
        onSubmit={(event) => event.preventDefault()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void onFile(event.dataTransfer.files[0])
        }}
      >
        <p className="recap-kicker">DPACER</p>
        <h1>Your year, from your Garmin.</h1>
        <p className="recap-detail">
          Drop the zip from Garmin Connect. It is read in this browser and never
          uploaded. Someone else's export makes a different recap.
        </p>
        <label className="recap-file">
          {phase === "reading" ? "Reading the export…" : "Choose export zip"}
          <input
            type="file"
            accept=".zip,application/zip"
            disabled={phase === "reading"}
            onChange={(event) => {
              void onFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />
        </label>
        <button
          type="button"
          className="recap-text"
          onClick={() => {
            const recap = buildRecap(sampleExport())
            if (recap) open(buildSlides(recap, { sample: true }), true)
          }}
        >
          Preview a sample year
        </button>
        {message ? <p className="recap-note">{message}</p> : null}
        <p className="recap-help">
          In Garmin Connect: account menu, Account Settings, then Export Your
          Data. When the zip arrives, drop it here. Workouts, daily steps, and
          sleep are the files that fill the story.
        </p>
        <p className="recap-help">
          <a href="/">Back to the pace planner</a>
        </p>
      </form>
    </main>
  )
}
