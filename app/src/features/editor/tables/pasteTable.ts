import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { evenWidths, scaleTo, sum } from "./grid";

/** Whether a table was copied from this document, with all of its data. */
export function isOwnTable(table: HTMLTableElement): boolean {
  const { token } = useDocumentInfo.getState();
  try {
    return JSON.parse(table.dataset.t ?? "{}").token === token && token !== "";
  } catch {
    return false;
  }
}

/** Width of a column or cell in twips. */
function widthOf(el: HTMLElement, available: number): number {
  const text = el.style.width || el.getAttribute("width") || "";
  const match = /^([\d.]+)(pt|px|%)?$/.exec(text.trim());
  if (!match) return 0;
  const value = Number(match[1]);
  if (match[2] === "%") return Math.round((value / 100) * available);
  return Math.round(value * (match[2] === "pt" ? 20 : 15));
}

function columnWidths(table: HTMLTableElement, available: number): number[] {
  const parts: HTMLTableCellElement[] = [...(table.rows[0]?.cells ?? [])];
  const columns = sum(parts.map((cell) => cell.colSpan));
  const cols = [...table.querySelectorAll("col")].flatMap((col) =>
    Array<number>(col.span || 1).fill(widthOf(col, available)),
  );
  const widths =
    cols.length === columns
      ? cols
      : parts.flatMap((cell) => evenWidths(widthOf(cell, available), cell.colSpan));
  if (widths.length === 0 || widths.some((w) => w <= 0)) return evenWidths(available, columns);
  return sum(widths) > available ? scaleTo(widths, available) : widths;
}

/** Works out widths and borders of a table from another app before it is parsed. */
export function prepareTable(table: HTMLTableElement, html: string) {
  const { page, tableStyles } = useDocumentInfo.getState();
  const available = page ? page.width - page.marginLeft - page.marginRight : 9026;
  table.dataset.grid = JSON.stringify(columnWidths(table, available));
  if (table.caption) {
    const line = table.ownerDocument.createElement("p");
    line.append(...table.caption.childNodes);
    table.before(line);
    table.caption.remove();
  }

  // Word says which tables have no borders. Others put them in style sheets or leave
  // them out, and then a table with lines is easier to work with.
  const fromWord = html.includes("urn:schemas-microsoft-com:office:word");
  const hasLines = [table, ...table.querySelectorAll("td, th")].some((el) =>
    /border[^;]*:[^;]*(solid|double|dotted|dashed)/i.test(el.getAttribute("style") ?? ""),
  );
  const grid = tableStyles.find((s) => s.name.toLowerCase() === "table grid");
  delete table.dataset.style;
  if (grid && (hasLines || !fromWord)) table.dataset.style = grid.id;
}
