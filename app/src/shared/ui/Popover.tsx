import { useEffect, useRef, useState, type ReactNode } from "react";

interface Props {
  label: string;
  /** Content of the button. */
  button: ReactNode;
  className?: string;
  children: (close: () => void) => ReactNode;
}

/** A button that opens a small panel. Closes on Escape or a click elsewhere. */
export function Popover({ label, button, className, children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="popover" ref={root}>
      <button
        type="button"
        className={className}
        title={label}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="true"
        // Keeps the text selection in the editor.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {button}
      </button>
      {open && <div className="popover-panel">{children(() => setOpen(false))}</div>}
    </div>
  );
}
