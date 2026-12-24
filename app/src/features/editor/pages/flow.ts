import type { EditorView } from "@tiptap/pm/view";
import type { FlowBlock } from "../../../ipc/layout";
import { blocksIn, type Spot } from "./blocks";
import { measureParagraph, propReader } from "./paragraphs";
import { measureTable, wholeBlock } from "./rows";

/** A block of the flow in the editor. */
export interface Source extends Spot {
  dom: HTMLElement;
  /** Lines above and below the text of a paragraph belong to it, unlike the space. */
  roomTop: number;
  /** Does not get around the end of a page by itself, or leaves its border or number behind. */
  stiff: boolean;
}

export interface MeasuredFlow {
  blocks: FlowBlock[];
  sources: Source[];
}

/** A range on the screen without text, in pixels from the top of the first page. */
export type Hole = [top: number, bottom: number];

/**
 * Measures everything that takes room, in document order. `holes` is where pages end at
 * the moment: paragraphs there are higher than their lines.
 */
export function measureFlow(view: EditorView, scale: number, top: number, holes: Hole[]): MeasuredFlow {
  const flow: MeasuredFlow = { blocks: [], sources: [] };
  const prop = propReader();
  let hole = 0;
  const isDivided = (from: number, to: number) => {
    const [start, end] = [(from - top) / scale, (to - top) / scale];
    while (hole < holes.length && holes[hole][1] <= start) hole++;
    return hole < holes.length && holes[hole][0] < end;
  };

  for (const { node, pos } of blocksIn(view.state.doc, 0)) {
    const dom = view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) continue;
    if (node.type.name === "paragraph") {
      const { block, roomTop, stiff } = measureParagraph(node, dom, scale, prop, isDivided);
      flow.blocks.push(block);
      flow.sources.push({ pos, node, dom, roomTop, stiff });
      continue;
    }
    flow.blocks.push(
      node.type.name === "table"
        ? measureTable(view, { node, pos }, dom, scale, prop)
        : wholeBlock(dom.getBoundingClientRect().height / scale),
    );
    flow.sources.push({ pos, node, dom, roomTop: 0, stiff: false });
  }
  return flow;
}
