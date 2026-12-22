import type { Node } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { FlowBlock } from "../../../ipc/layout";
import type { ParagraphProps } from "../../../ipc/types";
import { paragraphStyle, useDocumentInfo } from "../../../shared/state/documentInfo";
import { fitLines, measureLines } from "./lines";

/** A block of the flow in the editor. */
export interface Source {
  pos: number;
  node: Node;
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

interface Known {
  width: number;
  /** Height of the lines while nothing was between them. */
  height: number | null;
  parts: number[][];
}

/** Measuring lines is slow. Paragraphs that did not change keep them. */
const known = new WeakMap<Node, Known>();

const px = (value: string) => parseFloat(value) || 0;

function propReader() {
  const { styles } = useDocumentInfo.getState();
  return <K extends keyof ParagraphProps>(node: Node, name: K): ParagraphProps[K] =>
    node.attrs[name] ?? paragraphStyle(styles, node.attrs.style)?.paragraph[name];
}

/** Whether a merged cell reaches from each row into the next one. */
function joinedRows(table: Node): boolean[] {
  const joined = new Array<boolean>(table.childCount).fill(false);
  table.forEach((row, _, index) => {
    row.forEach((cell) => {
      for (let i = 0; i < cell.attrs.rowspan - 1; i++) joined[index + i] = true;
    });
  });
  return joined;
}

/**
 * A number, or short text before a tab, takes no width when the first line starts that much
 * to the left. It would then stay next to the end of the page.
 */
export const isStiff = (dom: HTMLElement, css: CSSStyleDeclaration) =>
  css.getPropertyValue("--border-top") !== "" ||
  dom.hasAttribute("data-marker") ||
  px(css.textIndent) < 0;

/** Rows of a table, without those that only make room for a page to end. */
export const rowsOf = (table: HTMLElement) =>
  [...table.querySelectorAll<HTMLElement>(":scope > tbody > tr:not(.page-gap)")];

/**
 * Measures everything that takes room, in document order. `holes` is where pages end at
 * the moment: paragraphs there are higher than their lines.
 */
export function measureFlow(view: EditorView, scale: number, top: number, holes: Hole[]): MeasuredFlow {
  const flow: MeasuredFlow = { blocks: [], sources: [] };
  const prop = propReader();
  let hole = 0;

  const paragraph = (node: Node, pos: number, dom: HTMLElement) => {
    const css = getComputedStyle(dom);
    const space = (side: "before" | "after") =>
      px(css.getPropertyValue(`--${side}`) || css.getPropertyValue(`--space-${side}`));
    const [before, after] = [space("before"), space("after")];
    const [above, below] = [px(css.paddingTop), px(css.paddingBottom)];
    const rect = dom.getBoundingClientRect();
    const [start, end] = [(rect.top - top) / scale, (rect.bottom - top) / scale];
    while (hole < holes.length && holes[hole][1] <= start) hole++;
    const divided = hole < holes.length && holes[hole][0] < end;
    const height = rect.height / scale - above - below;

    let lines = known.get(node);
    const outdated =
      !lines ||
      Math.abs(lines.width - rect.width / scale) > 0.01 ||
      (!divided && (lines.height === null || Math.abs(lines.height - height) > 0.05));
    if (outdated) {
      const parts = measureLines(dom, scale);
      lines = {
        width: rect.width / scale,
        height: divided ? null : height,
        parts: divided ? parts : fitLines(parts, height),
      };
      known.set(node, lines);
    }
    const parts = lines!.parts.map((part) => [...part]);
    const roomTop = above - before;
    const filled = parts.filter((part) => part.length > 0);
    const [first, last] = [filled[0], filled[filled.length - 1]];
    if (first && last) {
      first[0] += roomTop;
      last[last.length - 1] += below - after;
    }
    flow.blocks.push({
      type: "paragraph",
      before,
      after,
      parts,
      keepNext: prop(node, "keepNext") ?? false,
      keepLines: prop(node, "keepLines") ?? false,
      pageBreakBefore: prop(node, "pageBreakBefore") ?? false,
      widowControl: prop(node, "widowControl") ?? true,
    });
    flow.sources.push({ pos, node, dom, roomTop, stiff: isStiff(dom, css) });
  };

  const visit = (parent: Node, start: number) => {
    parent.forEach((node, offset) => {
      const pos = start + offset;
      const dom = view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement)) return;
      if (node.type.name === "toc") return visit(node, pos + 1);
      if (node.type.name === "paragraph") return paragraph(node, pos, dom);
      // Only marks a place and takes no room.
      if (dom.matches(".opaque-section")) return;
      const joined = node.type.name === "table" ? joinedRows(node) : [];
      const heights =
        node.type.name === "table"
          ? rowsOf(dom.matches("table") ? dom : dom.querySelector("table")!)
          : [dom];
      flow.blocks.push({
        type: "table",
        rows: heights.map((row, i) => ({
          height: row.getBoundingClientRect().height / scale,
          joined: joined[i] ?? false,
        })),
      });
      flow.sources.push({ pos, node, dom, roomTop: 0, stiff: false });
    });
  };
  visit(view.state.doc, 0);
  return flow;
}
