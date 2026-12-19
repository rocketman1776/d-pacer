import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { formatDelta } from "../../lib/pace";
import type { PlanView } from "../../lib/planView";
import { WORD, barScale, classify, clockFor, paceText, splitName, splitNum, unitTitle, unitWord } from "./format";
import { FlagIcon, LeftIcon, RightIcon } from "./icons";
import PaceInput from "./PaceInput";

/** Checkpoints under the bars fold after this many. */
const CP_FOLD = 12;

function Checkpoints({ view }: { view: PlanView }) {
  const [all, setAll] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cps = view.checkpoints;
  if (!cps.length) return null;
  const T = clockFor(view);
  const list = cps.length > CP_FOLD && !all ? cps.slice(0, CP_FOLD) : cps;
  return (
    <div className="cps">
      <h3 className="cps-h">Checkpoints</h3>
      <ul>
        {list.map((cp) => (
          <li key={`${cp.label}-${cp.units}`}>
            <span className="cp-name">
              {cp.label}
              {cp.halfway && cp.label !== "Halfway" && (
                <>
                  {" "}
                  <span className="tag tag-quiet">halfway</span>
                </>
              )}
            </span>
            <span className="cp-at num">{`${cp.units.toFixed(2)}\u00a0${view.unit}`}</span>
            <strong className="num">{T(cp.elapsed)}</strong>
          </li>
        ))}
      </ul>
      {cps.length > CP_FOLD && (
        <button
          aria-expanded={all}
          className="btn btn-line show-all"
          data-action="cps-all"
          id="cps-all"
          onClick={() => {
            setAll(!all);
            // The button stays put, so focus does too; keep it in view as the list grows or shrinks.
            requestAnimationFrame(() => buttonRef.current?.scrollIntoView({ block: "nearest", behavior: "auto" }));
          }}
          ref={buttonRef}
          type="button"
        >
          {all ? "Show fewer checkpoints" : `Show all ${cps.length} checkpoints`}
        </button>
      )}
    </div>
  );
}

interface Cue {
  text: string;
  left: boolean;
  right: boolean;
}

export default function PlanBars({
  view,
  manual,
  reveal,
  onPace,
}: {
  view: PlanView;
  manual: boolean;
  /** The first time a plan shows, the bars grow. */
  reveal: boolean;
  onPace: (index: number, seconds: number) => void;
}) {
  const { rows, unit, labels } = view;
  const [picked, setPicked] = useState(0);
  const sel = picked < rows.length ? picked : 0;
  const scrollRef = useRef<HTMLDivElement>(null);
  const paceRef = useRef<HTMLInputElement>(null);
  const pointer = useRef("mouse");
  /** After a pick: focus the bar or the pace field, and bring the bar into view. */
  const after = useRef<{ focus: "bar" | "pace" | null } | null>(null);
  const [cue, setCue] = useState<Cue>({ text: "", left: false, right: false });
  const T = clockFor(view);
  const avg = view.averageGoal || view.finalAverage;

  // Say how many bars are in view and fade the edge that has more.
  const measure = useCallback(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const bars = [...sc.querySelectorAll<HTMLElement>(".bar")];
    const box = sc.getBoundingClientRect();
    const seen = bars
      .map((bar, k) => {
        const r = bar.getBoundingClientRect();
        return r.left >= box.left - 2 && r.right <= box.right + 2 ? k : -1;
      })
      .filter((k) => k >= 0);
    const more = sc.scrollWidth > sc.clientWidth + 2;
    const left = more && sc.scrollLeft > 2;
    const right = more && sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2;
    let text = "";
    if (more && seen.length) {
      const name = (k: number) => (rows[k].isHalf ? splitNum(rows[k]) : String(k + 1));
      const tail = right && left ? "Scroll sideways for the rest." : right ? "Scroll right for the rest." : "Scroll left for the first ones.";
      text = `Showing ${labels.plural} ${name(seen[0])} to ${name(seen[seen.length - 1])} of ${rows.length}. ${tail}`;
    }
    setCue((prev) => (prev.text === text && prev.left === left && prev.right === right ? prev : { text, left, right }));
  }, [rows, labels.plural]);

  useLayoutEffect(() => {
    const job = after.current;
    after.current = null;
    if (job) {
      const bar = scrollRef.current?.querySelector<HTMLElement>(`.bar[data-row="${sel}"]`);
      if (job.focus === "pace" && paceRef.current) {
        paceRef.current.focus();
        paceRef.current.select();
      } else if (job.focus === "bar") bar?.focus({ preventScroll: true });
      bar?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    measure();
  });

  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 120);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [measure]);

  const pick = (to: number, focus: "bar" | "pace" | null) => {
    const index = Math.max(0, Math.min(rows.length - 1, to));
    after.current = { focus };
    setPicked(index);
    // Picking the bar that is already picked does not re-render; run the follow-up now.
    if (index === sel) {
      after.current = null;
      const bar = scrollRef.current?.querySelector<HTMLElement>(`.bar[data-row="${index}"]`);
      if (focus === "pace" && paceRef.current) {
        paceRef.current.focus();
        paceRef.current.select();
      } else if (focus === "bar") bar?.focus({ preventScroll: true });
      bar?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  // The bars are one Tab stop; the arrow keys, Home and End move between splits.
  const onBarKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[
      event.key
    ];
    if (next == null) return;
    event.preventDefault();
    pick(next, "bar");
  };

  const scale = barScale(rows.map((r) => r.pace), view.averageGoal);
  const row = rows[sel];
  const title = unitTitle(unit);

  return (
    <>
      <figure className="chart chart-bars">
        <figcaption className="legend">
          <span>
            <i aria-hidden="true" className="sw faster" />
            Faster than goal pace
          </span>
          <span>
            <i aria-hidden="true" className="sw slower" />
            Slower
          </span>
          <span>
            <i aria-hidden="true" className="sw even" />
            On goal pace
          </span>
          <span className="legend-note">{`Taller bar, faster ${labels.singular}`}</span>
        </figcaption>
        <div className={`bars-frame${cue.left ? " more-left" : ""}${cue.right ? " more-right" : ""}`} id="bars-frame">
          <div className={`bars-scroll${reveal ? " grow" : ""}`} id="bars-scroll" onScroll={measure} ref={scrollRef}>
            <div aria-label={`${title} by ${labels.singular} bars. Use the arrow keys to move between ${labels.plural}.`} className="bars" role="group">
              {rows.map((r, i) => {
                const cls = classify(r.pace, avg);
                const h = scale.bar(r.pace);
                const w = r.isPartial ? Math.max(30, r.distance * 100) : 100;
                const on = i === sel;
                return (
                  <button
                    aria-label={`${splitName(r, unit)}, ${paceText(r.pace)} per ${labels.singular}, ${WORD[cls]}${r.warm ? ", easy" : ""}, elapsed ${T(r.elapsed)}`}
                    aria-pressed={on}
                    className={`bar${on ? " is-sel" : ""}`}
                    data-action="bar"
                    data-row={i}
                    key={i}
                    onClick={() => pick(i, manual && pointer.current !== "touch" ? "pace" : "bar")}
                    onKeyDown={(event) => onBarKey(event, i)}
                    onPointerDown={(event) => {
                      pointer.current = event.pointerType || "mouse";
                    }}
                    style={{ "--i": i } as CSSProperties}
                    tabIndex={on ? 0 : -1}
                    type="button"
                  >
                    <span className="bar-pace num">{paceText(r.pace)}</span>
                    <span className="bar-track">
                      <span className={`bar-fill ${cls}`} style={{ height: `${h.toFixed(1)}%`, width: `${w}%` }} />
                    </span>
                    <span className="bar-num num">
                      {r.isPartial && <FlagIcon />}
                      {splitNum(r)}
                    </span>
                    <span className="bar-el">{unitWord(unit)}</span>
                  </button>
                );
              })}
              {scale.goalLine != null && (
                <div aria-hidden="true" className="goal-line">
                  <div className="goal-at" data-goal-line style={{ height: `${scale.goalLine.toFixed(1)}%` }}>
                    <span className="goal-tag num">{`Goal ${paceText(view.averageGoal)}/${unit}`}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <p aria-hidden="true" className="bars-cue" hidden={!cue.text} id="bars-cue">
          {cue.text}
        </p>
      </figure>
      <div aria-live="polite" className="detail">
        <div className="detail-nav">
          <button
            aria-label={`Previous ${labels.singular}`}
            className="icon-btn"
            data-action="bar"
            data-row={Math.max(0, sel - 1)}
            disabled={sel === 0}
            onClick={() => pick(sel - 1, null)}
            type="button"
          >
            <LeftIcon />
          </button>
          <h3 className="detail-h">
            {splitName(row, unit)}
            {row.warm && (
              <>
                {" "}
                <span className="tag">easy</span>
              </>
            )}
          </h3>
          <button
            aria-label={`Next ${labels.singular}`}
            className="icon-btn"
            data-action="bar"
            data-row={Math.min(rows.length - 1, sel + 1)}
            disabled={sel === rows.length - 1}
            onClick={() => pick(sel + 1, null)}
            type="button"
          >
            <RightIcon />
          </button>
        </div>
        <div className="detail-grid">
          <div>
            <label htmlFor="bar-pace">{`Target pace /${unit}`}</label>
            <PaceInput
              className="bar-input num"
              data-row={row.index}
              disabled={view.oneUnitHalves}
              id="bar-pace"
              onCommit={(seconds) => onPace(row.index, seconds)}
              onPointerDown={(event) => {
                pointer.current = event.pointerType || "mouse";
              }}
              pace={row.pace}
              ref={paceRef}
              selectOnCommit={pointer.current !== "touch"}
              unit={unit}
            />
          </div>
          <div>
            <span className="dk">Average pace</span>
            <strong className="num">{paceText(row.average)}</strong>
          </div>
          <div>
            <span className="dk">Elapsed</span>
            <strong className="num">{T(row.elapsed)}</strong>
          </div>
          {manual && view.averageGoal > 0 && (
            <div>
              <span className="dk">Vs goal</span>
              <strong className={`num delta ${Math.round(row.delta) > 0 ? "is-behind" : "is-ahead"}`}>{formatDelta(row.delta)}</strong>
            </div>
          )}
        </div>
        <p className="control-note">
          {view.oneUnitHalves
            ? "Halves follow the pacing you picked."
            : manual
              ? "Type a pace and press Enter. The other splits stay as they are."
              : "Change this pace to switch to splits set by hand."}
        </p>
      </div>
      <Checkpoints view={view} />
    </>
  );
}
