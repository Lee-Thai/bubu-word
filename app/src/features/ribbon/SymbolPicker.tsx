import { vi } from "../../shared/i18n/vi";
import { SYMBOLS } from "./symbols";

/** Stays open, because symbols often come in rows. */
export function SymbolPicker({ onPick }: { onPick: (symbol: string) => void }) {
  return (
    <div className="symbol-picker">
      {Object.entries(vi.symbols.sets).map(([name, label]) => (
        <section key={name} aria-label={label}>
          <h2>{label}</h2>
          <div className="symbol-grid">
            {Array.from(SYMBOLS[name as keyof typeof SYMBOLS], (symbol) => (
              <button
                key={symbol}
                type="button"
                className="ribbon-button"
                // Keeps the text selection in the editor.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(symbol)}
              >
                {symbol}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
