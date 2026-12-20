import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { formatDelta } from "../../lib/pace";
import type { PlanView } from "../../lib/planView";
import {
  WORD,
  barScale,
  checkpointText,
  checkpointsByRow,
  classify,
  flagMeetsLine,
  flagsNearTag,
  snugFlagBox,
  clockFor,
  paceText,
  splitName,
  splitNum,
  unitTitle,
  unitWord,
} from "./format";
import { FlagIcon, LeftIcon, RightIcon } from "./icons";
import PaceInput from "./PaceInput";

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
  /** Rows whose flag the sticky goal tag covers at this scroll: they hop over the goal line until they scroll clear. */
  const [hop, setHop] = useState<number[]>([]);
  /** The runner has picked a bar this time: the checkpoint hint goes. */
  const [touched, setTouched] = useState(false);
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

  // Which flags would touch the goal tag where it sits now. Each flag is measured at its snug place (from its bar's
  // height, not where it is drawn), so a hop never feeds back into the next measure.
  const dodge = useCallback(() => {
    const sc = scrollRef.current;
    const tag = sc?.querySelector<HTMLElement>(".goal-tag");
    if (!sc || !tag) return setHop((prev) => (prev.length ? [] : prev));
    const ring = parseFloat(getComputedStyle(tag).getPropertyValue("--tag-ring")) || 0;
    const t = tag.getBoundingClientRect();
    const box = { left: t.left - ring, right: t.right + ring, top: t.top - ring, bottom: t.bottom + ring };
    const flags = [...sc.querySelectorAll<HTMLElement>(".bar-flag")].map((flag) => {
      const bar = flag.closest<HTMLElement>(".bar")!;
      const h = parseFloat(bar.querySelector<HTMLElement>(".bar-fill")!.style.height) || 0;
      return { row: Number(bar.dataset.row), box: snugFlagBox(flag.parentElement!.getBoundingClientRect(), h) };
    });
    const next = flagsNearTag(flags, box);
    setHop((prev) => (prev.length === next.length && prev.every((r, k) => r === next[k]) ? prev : next));
  }, []);
  const frame = useRef(0);
  const dodgeSoon = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(dodge);
  }, [dodge]);
  useEffect(() => {
    window.addEventListener("resize", dodgeSoon);
    // The tag's width changes once the web font lands.
    document.fonts?.ready.then(dodgeSoon, () => {});
    return () => {
      cancelAnimationFrame(frame.current);
      window.removeEventListener("resize", dodgeSoon);
    };
  }, [dodgeSoon]);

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
    dodge();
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
    setTouched(true);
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
  // Checkpoints, by the bar whose split holds them: one flag per bar (DPA-10).
  const cpsByRow = checkpointsByRow(rows, view.checkpoints);
  const flagged = cpsByRow.some((list) => list.length > 0);
  const cpWords = (i: number) => (cpsByRow[i] ?? []).map((cp) => checkpointText(cp, T)).join(", ");
  /** Where a bar's flag stands, as % of the track: snug on its bar, or just over the goal line while the sticky goal
      tag covers it (then it drops back as it scrolls clear). */
  /** A flag stands over the goal line when the tag covers it (at this scroll) or when, snug, it would sit on the line. */
  const overLine = (i: number, h: number) => scale.goalLine != null && (hop.includes(i) || flagMeetsLine(h, scale.goalLine));
  const flagBase = (i: number, h: number) => (overLine(i, h) ? Math.max(h, scale.goalLine!) : h);
  // The card speaks for the picked bar only, so its title and checkpoint line always agree; hover just tints a bar.
  const cpLine = cpsByRow[sel]?.length ? `${splitName(row, unit)} \u00b7 ${paceText(row.pace)}/${unit} \u00b7 ${cpWords(sel)}` : "";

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
          <div className={`bars-scroll${reveal ? " grow" : ""}`} id="bars-scroll" onScroll={() => {
              measure();
              dodgeSoon();
            }} ref={scrollRef}>
            <div
              aria-label={`${title} by ${labels.singular} bars.${flagged ? " Flags mark checkpoints." : ""} Use the arrow keys to move between ${labels.plural}.`}
              className="bars"
              role="group"
            >
              {rows.map((r, i) => {
                const cls = classify(r.pace, avg);
                const h = scale.bar(r.pace);
                const w = r.isPartial ? Math.max(30, r.distance * 100) : 100;
                const on = i === sel;
                const cps = cpWords(i);
                return (
                  <button
                    aria-label={`${splitName(r, unit)}, ${paceText(r.pace)} per ${labels.singular}, ${WORD[cls]}${r.warm ? ", easy" : ""}, elapsed ${T(r.elapsed)}${cps ? `, checkpoint${cpsByRow[i].length > 1 ? "s" : ""} ${cps}` : ""}`}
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
                      {cps && (
                        <span
                          aria-hidden="true"
                          className={`bar-flag${overLine(i, h) ? " is-hop" : ""}`}
                          style={{ bottom: `calc(${flagBase(i, h).toFixed(1)}% + 3px)` }}
                        >
                          <FlagIcon />
                        </span>
                      )}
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
        {cpLine ? (
          <p className="detail-cp" id="detail-cp">
            <FlagIcon />
            <span>{cpLine}</span>
          </p>
        ) : (
          flagged &&
          !touched && (
            <p className="detail-cp is-hint" id="detail-cp">
              Tap a flagged bar to see its checkpoint.
            </p>
          )
        )}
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
    </>
  );
}
