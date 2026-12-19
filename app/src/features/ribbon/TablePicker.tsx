import { useState } from "react";
import { vi } from "../../shared/i18n/vi";

const ROWS = 8;
const COLUMNS = 10;
/** Word allows 63 columns. Very long tables would make typing slow. */
const MAX = { rows: 200, columns: 63 };

const valid = (text: string, max: number) => {
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : null;
};

/** Size of a new table: a grid to point at, and fields for larger ones. */
export function TablePicker({ onPick }: { onPick: (rows: number, columns: number) => void }) {
  const t = vi.table;
  const [over, setOver] = useState({ rows: 0, columns: 0 });
  const [fields, setFields] = useState({ rows: "3", columns: "3" });
  const rows = valid(fields.rows, MAX.rows);
  const columns = valid(fields.columns, MAX.columns);

  const field = (name: "columns" | "rows", label: string) => (
    <label className="spacing-field">
      {label}
      <input
        inputMode="numeric"
        value={fields[name]}
        aria-invalid={(name === "rows" ? rows : columns) === null}
        onChange={(e) => setFields({ ...fields, [name]: e.target.value.trim() })}
      />
    </label>
  );

  return (
    <form
      className="table-picker"
      onSubmit={(e) => {
        e.preventDefault();
        if (rows && columns) onPick(rows, columns);
      }}
    >
      <span aria-live="polite">
        {over.rows ? t.size(over.columns, over.rows) : t.insert}
      </span>
      <div
        className="table-picker-grid"
        style={{ gridTemplateColumns: `repeat(${COLUMNS}, auto)` }}
        onMouseLeave={() => setOver({ rows: 0, columns: 0 })}
      >
        {Array.from({ length: ROWS * COLUMNS }, (_, i) => {
          const cell = { rows: Math.floor(i / COLUMNS) + 1, columns: (i % COLUMNS) + 1 };
          return (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              aria-label={t.size(cell.columns, cell.rows)}
              aria-pressed={cell.rows <= over.rows && cell.columns <= over.columns}
              onMouseEnter={() => setOver(cell)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(cell.rows, cell.columns)}
            />
          );
        })}
      </div>
      {field("columns", t.columns)}
      {field("rows", t.rows)}
      {(!rows || !columns) && (
        <p className="table-picker-error" role="alert">
          {t.sizeRange(MAX.columns, MAX.rows)}
        </p>
      )}
      <button type="submit" className="button" disabled={!rows || !columns}>
        {t.insert}
      </button>
    </form>
  );
}
