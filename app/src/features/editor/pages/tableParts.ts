import type { FlowBlock, FlowPage, FlowTable } from "../../../ipc/layout";
import { cellsAcross } from "./cellBreaks";
import type { Source } from "./flow";
import { rowsOf, tableIn } from "./rows";

/** Classes that show the state of the editor. */
const STATES = [
  "ProseMirror-selectednode", "selectedCell", "search-match", "search-current", "page-top", "cell-cut",
];

export function clean(copy: HTMLElement) {
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>(STATES.map((s) => `.${s}`).join())]) {
    el.classList.remove(...STATES);
  }
  copy.querySelectorAll(".page-holes").forEach((holes) => holes.remove());
  return copy;
}

/** Free pictures are left out. They are drawn once for the whole page. */
export function copyOf(dom: HTMLElement): HTMLElement {
  const copy = clean(dom.cloneNode(true) as HTMLElement);
  copy.querySelectorAll(".float-anchor").forEach((anchor) => anchor.replaceChildren());
  return copy;
}

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** A table of the same kind with other rows. */
function shell(table: HTMLElement, rows: HTMLElement[]): HTMLElement {
  const copy = table.cloneNode(false) as HTMLElement;
  const columns = table.querySelector(":scope > colgroup");
  if (columns) copy.append(columns.cloneNode(true));
  copy.appendChild(document.createElement("tbody")).append(...rows);
  return copy;
}

export const headerCount = ({ rows }: FlowTable) => {
  const count = rows.findIndex((row) => !row.header);
  return Math.max(0, count);
};

/** The rows that repeat on every page, as a table of their own. */
export function copyHeader(source: Source, block: FlowTable): HTMLElement {
  const table = tableIn(source.dom);
  return shell(table, rowsOf(table).slice(0, headerCount(block)).map(copyOf));
}

interface Place {
  block: number;
  line: number;
}

/** The blocks of a cell between two places. A paragraph there is cut off at its lines. */
function contentBetween(doms: HTMLElement[], blocks: FlowBlock[], from: Place, to: Place) {
  const parts: HTMLElement[] = [];
  for (let i = from.block; i < blocks.length && i <= to.block; i++) {
    const [block, dom] = [blocks[i], doms[i]];
    const first = i === from.block ? from.line : 0;
    const last = i === to.block ? to.line : Infinity;
    if (last === 0) break;
    const copy = copyOf(dom);
    const lines = block.type === "paragraph" ? block.parts.flat() : [];
    if (block.type === "table" || (first === 0 && last >= lines.length)) {
      parts.push(copy);
      continue;
    }
    const above = first === 0 ? 0 : block.before + sum(lines.slice(0, first));
    const shown =
      sum(lines.slice(first, last)) +
      (first === 0 ? block.before : 0) +
      (last >= lines.length ? block.after : 0);
    copy.style.marginTop = `${-above}px`;
    const part = document.createElement("div");
    part.className = "cell-part";
    part.style.height = `${shown}px`;
    part.append(copy);
    parts.push(part);
  }
  return parts;
}

/**
 * The part of a table on one page. `from` is that page when the table goes on there, and
 * `to` the next one when the table does so again.
 */
export function copyPart(
  source: Source,
  block: FlowTable,
  from: FlowPage | null,
  to: FlowPage | null,
): HTMLElement {
  const table = tableIn(source.dom);
  const doms = rowsOf(table);
  const first = from?.start.line ?? 0;
  const end = to ? to.start.line + (to.divided ? 1 : 0) : doms.length;
  const rows: HTMLElement[] = [];
  if (from && from.header > 0) {
    rows.push(...doms.slice(0, headerCount(block)).map(copyOf));
  }

  for (let line = first; line < end; line++) {
    const row = doms[line].cloneNode(false) as HTMLElement;
    const goesOn = (from?.divided && line === first) || (to?.divided && line === end - 1);
    if (goesOn) row.style.height = "";
    for (const { top, bottom, index } of cellsAcross(source.node, line)) {
      if (top < line && line > first) continue;
      const dom = doms[top].cells[index];
      const isHere = (page: FlowPage | null) =>
        page?.cuts.find((cut) => cut.row === top && cut.cell === index)?.at;
      // Without a cut, a cell that started before has all of its text there.
      const before = top < first || (top === first && from?.divided);
      const start = isHere(from) ?? { block: before ? Infinity : 0, line: 0 };
      const stop = isHere(to) ?? { block: Infinity, line: 0 };
      const cell = clean(dom.cloneNode(false) as HTMLElement) as HTMLTableCellElement;
      cell.rowSpan = Math.min(bottom, end) - line;
      const content = [...dom.children].filter((el) => !el.matches(".page-holes, .opaque-section"));
      const flat = content.flatMap((el) => (el.matches(".toc") ? [...el.children] : [el]));
      const { blocks } = block.rows[top].cells[index];
      cell.append(...contentBetween(flat as HTMLElement[], blocks, start, stop));
      row.append(cell);
    }
    rows.push(row);
  }
  return shell(table, rows);
}
