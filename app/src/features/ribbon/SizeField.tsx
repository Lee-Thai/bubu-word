import { useEffect, useRef, useState } from "react";

interface FieldProps {
  label: string;
  value: string;
  onApply: (value: string) => boolean;
  onLeave: () => void;
}

/** A length. Enter or leaving the field applies it, Escape restores it. */
export function SizeField({ label, value, onApply, onLeave }: FieldProps) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);

  /** Set while a key press gives the focus back, so that leaving does not apply again. */
  const done = useRef(false);

  const leave = () => {
    done.current = true;
    onLeave();
    done.current = false;
  };

  const apply = () => {
    if (done.current) return;
    if (typed !== value && !onApply(typed)) setTyped(value);
  };

  return (
    <label className="size-field">
      {label}
      <input
        inputMode="decimal"
        value={typed}
        onMouseDown={(e) => {
          // The click would put a cursor in the number that focusing has just selected.
          if (document.activeElement === e.currentTarget) return;
          e.preventDefault();
          e.currentTarget.focus();
        }}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Otherwise the same key press also presses the button of a message.
            e.preventDefault();
            apply();
            leave();
          }
          if (e.key === "Escape") {
            setTyped(value);
            leave();
          }
        }}
        onBlur={apply}
      />
    </label>
  );
}
