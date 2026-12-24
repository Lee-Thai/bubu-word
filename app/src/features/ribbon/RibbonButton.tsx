import type { ReactNode } from "react";

interface Props {
  label: string;
  /** Longer text for the tooltip. */
  hint?: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  children?: ReactNode;
}

/** Shows `label` as text unless an icon is given as children. */
export function RibbonButton({ label, hint, onClick, active, disabled, className = "", children }: Props) {
  return (
    <button
      type="button"
      className={`ribbon-button ${className}`}
      title={hint ?? label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keeps the text selection in the editor.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children ?? label}
    </button>
  );
}

export function RibbonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ribbon-group" role="group" aria-label={label}>
      <div className="ribbon-group-body">{children}</div>
      <span className="ribbon-group-label">{label}</span>
    </div>
  );
}
