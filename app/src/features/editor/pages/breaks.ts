import type { Node } from "@tiptap/pm/model";
import type { FlowPage } from "../../../ipc/layout";
import type { PageBox } from "../../../shared/document/pageBoxes";
import type { Spot } from "./blocks";
import { addCellBreaks } from "./cellBreaks";
import type { Hole, MeasuredFlow } from "./flow";

const isBreak = (node: Node) => node.type.name === "hardBreak" || node.type.name === "pageBreak";

/** A picture that stands freely on the page takes no room in the line. */
const isFloat = (node: Node) => node.type.name === "image" && !!node.attrs.float;

/** Offsets in a paragraph of the breaks, or of its end, that have a line for themselves. */
export function blankLines(paragraph: Node): number[] {
  const found: number[] = [];
  let last: Node | null = null;
  paragraph.forEach((node, offset) => {
    if (isFloat(node)) return;
    if (isBreak(node) && (!last || isBreak(last))) found.push(offset);
    last = node;
  });
  const end = last as Node | null;
  const empty = !end && paragraph.childCount > 0;
  if (empty || end?.type.name === "hardBreak") found.push(paragraph.content.size);
  return found;
}

/** How the text gets around the places where pages end. */
export interface Breaks {
  /**
   * Lines cannot be in here. Text flows around them by itself, so typing never has to
   * wait for the layout.
   */
  holes: Hole[];
  /** Room between the rows of tables, before the row with that index. */
  gaps: (Spot & { row: number; height: number })[];
  /** Blocks that have to be moved as a whole, because of the line above them or in cells. */
  moved: (Spot & { margin: number })[];
  /** Paragraphs with empty lines, which a hole would not push away. */
  blank: Spot[];
  /** Cells on two pages, with holes for their own text. */
  cells: (Spot & { holes: Hole[] })[];
}

/** Most a line can be off its measured place. */
export const TOLERANCE = 3;

export const noBreaks = (): Breaks => ({ holes: [], gaps: [], moved: [], blank: [], cells: [] });

export function breaksOf({ blocks, sources }: MeasuredFlow, pages: FlowPage[], boxes: PageBox[]): Breaks {
  const breaks = noBreaks();
  for (let i = 1; i < pages.length; i++) {
    const { start, header, cuts } = pages[i];
    const end = boxes[i - 1].textTop + pages[i - 1].used;
    const top = boxes[i].textTop + header;
    const block = blocks[start.block];
    const { node, pos, stiff } = sources[start.block];
    if (block.type === "table") {
      if (cuts.length > 0) continue;
      if (start.line > 0) {
        breaks.gaps.push({ node, pos, row: start.line, height: top - end });
        continue;
      }
    }
    if (block.type === "paragraph" && start.line === 0 && stiff) {
      const last = blocks[start.block - 1];
      const after = last?.type === "paragraph" ? last.after : 0;
      const margin = Math.max(0, top - block.before - end - after);
      breaks.moved.push({ node, pos, margin });
      continue;
    }
    if (block.type === "paragraph" && blankLines(node).length > 0) {
      breaks.blank.push({ node, pos });
    }
    breaks.holes.push([Math.min(end + TOLERANCE, top), top]);
  }
  addCellBreaks(breaks, { blocks, sources }, pages, boxes);
  return breaks;
}
