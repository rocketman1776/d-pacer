import { useEffect, useState } from "react"
import dpacerLogo from "../assets/dpacer-logo.webp"
import dpacerLogoDark from "../assets/dpacer-logo-dark.webp"
import ThemeToggle from "../components/ThemeToggle"
import Footer from "../planner/Footer"
import useTheme from "../lib/useTheme"
import MapIntro from "./MapIntro"
import { ingestJson } from "./parseExport"
import { exportFiles, jsonFilesFrom, strengthSetsFrom } from "./readZip"
import { sampleRecap } from "./sample"
import { buildSlides, type Slide } from "./slides"
import ShareDialog from "./ShareDialog"
import SlideView from "./SlideView"
import type { RouteMapData } from "./routeMap"
import { buildRecap } from "./stats"
import { emptyExport } from "./types"

/** The slides are drawn at the designed phone size, then scaled to fit the window. */
const PHONE_W = 504
const PHONE_H = 896
const CONTROLS_H = 56

function measurePhoneScale(): number {
  if (typeof document === "undefined") return 1
  const root = document.documentElement
  return Math.min(
    root.clientWidth / PHONE_W,
    (root.clientHeight - CONTROLS_H) / PHONE_H,
  )
}

function usePhoneScale(): number {
  const [scale, setScale] = useState(measurePhoneScale)
  useEffect(() => {
    const update = () => setScale(measurePhoneScale())
    const observer = new ResizeObserver(update)
    observer.observe(document.documentElement)
    window.addEventListener("resize", update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", update)
    }
  }, [])
  return Math.max(0.3, scale)
}

export default function RecapApp() {
  const { isDark, toggle: toggleTheme } = useTheme()
  const [phase, setPhase] = useState<"pick" | "reading" | "play" | "error">(
    "pick",
  )
  const [message, setMessage] = useState("")
  const [sample, setSample] = useState(false)
  const [slides, setSlides] = useState<Slide[]>([])
  const [index, setIndex] = useState(0)
  const [shareNote, setShareNote] = useState("")
  const [shareOpen, setShareOpen] = useState(false)

  const [mapData, setMapData] = useState<RouteMapData | null>(null)
  /**
   * A distance slide is two steps, its map and then its numbers. True while on the map step;
   * mapRun remounts the map so it plays again each time someone steps onto it.
   */
  const [atMap, setAtMap] = useState(true)
  const [mapRun, setMapRun] = useState(0)

  const slide = slides[index]
  const scale = usePhoneScale()
  const hasMap = (item: Slide | undefined) =>
    item?.mapMiles != null && mapData != null && !prefersReducedMotion()
  const showMap = phase === "play" && hasMap(slide) && atMap

  const showMapStep = () => {
    setAtMap(true)
    setMapRun((run) => run + 1)
  }
  const goNext = () => {
    if (showMap) {
      setAtMap(false)
      return
    }
    if (index >= slides.length - 1) return
    setIndex(index + 1)
    showMapStep()
  }
  /** Back from a slide's numbers replays its map; back from a map lands on the previous slide's numbers. */
  const goBack = () => {
    if (hasMap(slide) && !atMap) {
      showMapStep()
      return
    }
    if (index === 0) return
    setIndex(index - 1)
    setAtMap(false)
  }

  // The map is a separate chunk, fetched while the person picks their export.
  useEffect(() => {
    let live = true
    import("./routeMapData.json")
      .then((module) => {
        if (live) setMapData(module.default as RouteMapData)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (phase !== "play" || shareOpen) return
      if (event.key === "ArrowRight" || event.key === " ") {
        event.preventDefault()
        goNext()
      }
      if (event.key === "ArrowLeft") goBack()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const open = (next: Slide[], isSample: boolean) => {
    setSlides(next)
    showMapStep()
    setIndex(0)
    setSample(isSample)
    setShareNote("")
    setShareOpen(false)
    setPhase("play")
  }

  const onFiles = async (picked: File[]) => {
    if (!picked.length) return
    setPhase("reading")
    setMessage("")
    try {
      const files = await exportFiles(picked)
      const data = emptyExport()
      for (const entry of await jsonFilesFrom(files)) ingestJson(entry.text, data)
      // The activity summaries already carry Garmin's lifting volume; open .fit files only when they don't.
      const strength = data.activities.filter((activity) => activity.sportId === "strength")
      if (strength.some((activity) => !activity.liftedPounds)) {
        data.strengthSets = await strengthSetsFrom(
          files,
          data.activities.map((activity) => ({
            id: activity.id,
            strength: activity.sportId === "strength",
          })),
        )
      }
      const recap = buildRecap(data)
      if (!recap) {
        setMessage(
          "That zip didn't include activities, daily steps, or sleep we can read. Export your data from Garmin Account Data Management, then drop that zip here.",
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
    const back = goBack
    const shareView = slides.find((item) => item.view.kind === "share")?.view
    const shareYear =
      shareView?.kind === "share" ? shareView.year : new Date().getFullYear()
    const next = goNext
    return (
      <main className="recap-root is-play">
        <div
          className="rs-stage"
          style={{ width: PHONE_W * scale, height: PHONE_H * scale }}
        >
          <div
            className={`rs-phone theme-${slide.theme}`}
            style={{ transform: `scale(${scale})` }}
          >
            <div className="rs-progress" aria-hidden="true">
              {slides.map((item, itemIndex) => (
                <span
                  key={item.id}
                  className={itemIndex <= index ? "is-on" : ""}
                />
              ))}
            </div>
            {showMap && mapData && slide.mapMiles != null ? (
              <MapIntro
                key={`${slide.id}-${mapRun}`}
                data={mapData}
                miles={slide.mapMiles}
                kicker={slide.kicker}
              />
            ) : (
              <SlideView slide={slide} onShare={() => setShareOpen(true)} />
            )}
            <button
              type="button"
              className="rs-tap rs-tap-back"
              aria-label="Previous slide"
              onClick={back}
            />
            <button
              type="button"
              className="rs-tap rs-tap-next"
              aria-label="Next slide"
              onClick={next}
            />
          </div>
        </div>
        <div className="rs-controls">
          {sample ? <span>Sample year, not your data</span> : null}
          <button type="button" onClick={back} disabled={index === 0}>
            Back
          </button>
          <button
            type="button"
            onClick={next}
            disabled={index === slides.length - 1}
          >
            Next
          </button>
          <button type="button" onClick={() => setPhase("pick")}>
            Start over
          </button>
        </div>
        {shareNote ? <p className="recap-note">{shareNote}</p> : null}
        {shareOpen ? (
          <ShareDialog
            slides={slides}
            mapData={mapData}
            year={shareYear}
            onClose={() => setShareOpen(false)}
            onShareText={() => {
              setShareOpen(false)
              void share()
            }}
          />
        ) : null}
      </main>
    )
  }

  // The upload page only: the slides, the share dialog and the story/video exports return above and
  // never include the footer.
  return (
    <div className="recap-root">
      <header className="recap-top">
        <a className="recap-logo" href={import.meta.env.BASE_URL}>
          <img alt="DPACER home" className="recap-logo-img" height={51} src={isDark ? dpacerLogoDark : dpacerLogo} width={180} />
        </a>
        <ThemeToggle className="recap-icon-btn" isDark={isDark} onToggle={toggleTheme} />
      </header>
      <main className="recap-main">
      <form
        className="recap-upload"
        onSubmit={(event) => event.preventDefault()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          void droppedFiles(event.dataTransfer).then(onFiles)
        }}
      >
        <div className="recap-intro">
          <p className="recap-kicker">Garmin recap</p>
          <h1>
            <span>Your Garmin recap:</span>{" "}
            <span>your year in&nbsp;motion.</span>
          </h1>
          <p className="recap-detail">
            Turn a year of Garmin workouts, steps, sleep and heart data into a
            year in review you can watch and share.
          </p>
          <p className="recap-affil">A free DPACER tool, not affiliated with Garmin.</p>
          <p className="recap-privacy">
            <svg
              className="recap-lock"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
              <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
            </svg>
            <strong>Stays in your browser.</strong> Nothing is uploaded or saved,
            and your data is secured on your own device, so no one else can see
            it. Someone else's export makes a different recap.
          </p>
          <a className="recap-back" href={import.meta.env.BASE_URL}>
            Back to the pace planner
          </a>
        </div>
        <div className="recap-card">
          <h2>Start your recap</h2>
          <ol className="recap-steps">
            <li>
              <span>1</span>
              <p>
                Sign in to{" "}
                <a
                  href="https://www.garmin.com/account/datamanagement/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Garmin Account Data Management
                </a>{" "}
                and choose Export Your Data. Workouts, daily steps, and sleep
                fill the story.
              </p>
            </li>
            <li>
              <span>2</span>
              <p>When the zip arrives, add it below.</p>
            </li>
          </ol>
          <div className="recap-drop">
            <p>
              <span className="recap-drop-mouse">Drop the zip here</span>
              <span className="recap-drop-touch">Tap to pick your zip</span>
            </p>
            <label className="recap-file">
              {phase === "reading" ? "Reading the export…" : "Choose zip"}
              <input
                type="file"
                accept=".zip,application/zip"
                disabled={phase === "reading"}
                onChange={(event) => {
                  void onFiles([...(event.target.files ?? [])])
                  event.target.value = ""
                }}
              />
            </label>
          </div>
          <div className="recap-alt">
            <label className="recap-text recap-folder">
              Choose the folder
              <input
                type="file"
                disabled={phase === "reading"}
                {...{ webkitdirectory: "", directory: "" }}
                onChange={(event) => {
                  void onFiles([...(event.target.files ?? [])])
                  event.target.value = ""
                }}
              />
            </label>
            <button
              type="button"
              className="recap-text"
              onClick={() => {
                const recap = sampleRecap()
                if (recap) open(buildSlides(recap, { sample: true }), true)
              }}
            >
              Preview a sample year
            </button>
          </div>
          {message ? <p className="recap-note">{message}</p> : null}
        </div>
      </form>
      </main>
      <Footer />
    </div>
  )
}

/** A dropped zip arrives as one file; a dropped folder has to be walked. */
async function droppedFiles(transfer: DataTransfer): Promise<File[]> {
  const entries = [...transfer.items]
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => !!entry)
  if (!entries.some((entry) => entry.isDirectory)) return [...transfer.files]
  const files: File[] = []
  const visit = async (entry: FileSystemEntry, path: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      )
      files.push(withPath(file, `${path}${entry.name}`))
      return
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
        reader.readEntries(resolve, reject),
      )
      if (!batch.length) break
      for (const child of batch) await visit(child, `${path}${entry.name}/`)
    }
  }
  for (const entry of entries) await visit(entry, "")
  return files
}

function withPath(file: File, path: string): File {
  Object.defineProperty(file, "webkitRelativePath", { value: path })
  return file
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}
