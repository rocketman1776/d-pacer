import { useEffect, useRef, useState, type InputHTMLAttributes, type RefObject } from "react";
import { parsePace } from "../../lib/goalInput";
import type { Unit } from "../../lib/pace";
import { paceText } from "./format";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur" | "onKeyDown"> & {
  /** The pace shown, seconds per unit. */
  pace: number;
  unit: Unit;
  /** A new pace, typed and read. Text that can't be read puts the shown pace back. */
  onCommit: (seconds: number) => void;
  /** Select the new pace once it shows, while the field still has focus (the bar detail box does). */
  selectOnCommit?: boolean;
  ref?: RefObject<HTMLInputElement | null>;
};

/**
 * A split's pace, typed by hand. The text is the runner's while they type, so re-renders
 * never move the caret; it is read on Enter or on leaving the field, like the mock's change event.
 */
export default function PaceInput({ pace, unit, onCommit, selectOnCommit = false, ref: outerRef, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = outerRef ?? ownRef;
  const selectNext = useRef(false);
  const shown = paceText(pace);

  useEffect(() => {
    if (!selectNext.current) return;
    selectNext.current = false;
    if (ref.current && document.activeElement === ref.current) ref.current.select();
  }, [shown]);

  const commit = (fromEnter: boolean) => {
    if (draft == null) return;
    setDraft(null);
    const parsed = parsePace(draft, unit);
    if (!parsed || "error" in parsed) return;
    if (parsed.seconds === Math.round(pace)) return;
    selectNext.current = selectOnCommit && fromEnter;
    onCommit(parsed.seconds);
  };

  return (
    <input
      {...rest}
      autoComplete="off"
      inputMode="numeric"
      onBlur={() => commit(false)}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        commit(true);
      }}
      ref={ref}
      value={draft ?? shown}
    />
  );
}
