import type { FlowTable } from "../../../ipc/layout";
import { cellBorders, tableBorders } from "../../../shared/document/tables";
import { TableMap } from "@tiptap/pm/tables";
import { borderCss } from "../tables/cellCss";
import { pageScale } from "../tabs/layout";
import { cellsAcross } from "./cellBreaks";
import type { Layout } from "./layout";
import { rowsOf, tableIn } from "./rows";
import { copyHeader } from "./tableParts";

/** Where a table that goes on at the top of a page is cut off, from the top of the paper. */
export function cutLines({ pages, boxes }: Pick<Layout, "pages" | "boxes">, index: number, edge = 0) {
  const { divided, header } = pages[index];
  return {
    end: boxes[index - 1].textTop + pages[index - 1].used - (divided ? edge : 0),
    start: boxes[index].textTop + header,
  };
}

/**
 * Draws what a table shows again where it goes on: its header rows, and the lines that
 * close and open a row on two pages.
 */
export function drawRepeats(host: HTMLElement, layout: Layout) {
  const { blocks, sources, pages, boxes } = layout;
  const paper = host.closest(".page")?.getBoundingClientRect();
  const scale = pageScale(host);
  if (!paper || scale === 0) return;
  const fresh = document.createElement("div");
  pages.forEach(({ start, header, cuts }, index) => {
    const [block, source] = [blocks[start.block], sources[start.block]];
    if (index === 0 || block?.type !== "table") return;
    const table = tableIn(source.dom);
    if (header > 0) {
      const copy = copyHeader(source, block as FlowTable);
      copy.style.left = `${(table.getBoundingClientRect().left - paper.left) / scale}px`;
      copy.style.top = `${boxes[index].textTop - block.edge}px`;
      fresh.append(copy);
    }
    if (cuts.length === 0) return;
    const { end, start: top } = cutLines(layout, index, block.edge);
    const map = TableMap.get(source.node);
    const shared = tableBorders(source.node);
    for (const cell of cellsAcross(source.node, start.line)) {
      const box = rowsOf(table)[cell.top].cells[cell.index].getBoundingClientRect();
      const at = map.map[cell.top * map.width + cell.left];
      const borders = cellBorders(source.node, map, at, shared);
      for (const [y, border] of [[end, borders.bottom], [top, borders.top]] as const) {
        // The header rows end with a line already.
        if (y === top && header > 0) continue;
        const line = document.createElement("div");
        line.className = "table-line";
        line.style.cssText = `top: ${y}px; left: ${(box.left - paper.left) / scale}px; width: ${box.width / scale}px`;
        line.style.borderTop = borderCss(border);
        fresh.append(line);
      }
    }
  });
  if (fresh.innerHTML !== host.innerHTML) host.replaceChildren(...fresh.childNodes);
}
