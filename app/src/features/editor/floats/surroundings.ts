import type { Area, Surroundings } from "../../../ipc/layout";
import type { Paper } from "./paper";

const px = (value: string) => parseFloat(value) || 0;

/** The room for text in the table cell around an element, on one page. */
function cellAround(element: HTMLElement, paper: Paper, index: number): Area | null {
  const cell = element.closest<HTMLElement>("td, th");
  if (!cell) return null;
  const { left, top, right, bottom } = paper.area(cell.getBoundingClientRect());
  const css = getComputedStyle(cell);
  const inner = (side: "Left" | "Top" | "Right" | "Bottom") =>
    px(css[`padding${side}`]) + px(css[`border${side}Width`]);
  return {
    left: left + inner("Left"),
    right: right - inner("Right"),
    top: Math.max(top + inner("Top"), paper.start(index)),
    bottom: Math.min(bottom - inner("Bottom"), paper.text(index).bottom),
  };
}

export interface Origin {
  left: number;
  /** Top of the paragraph on this page, with the space before it. */
  top: number;
  cell: Area | null;
}

/** What positions from the column and the paragraph count from, on one page. */
export function originOf(paragraph: HTMLElement, paper: Paper, index: number): Origin {
  const cell = cellAround(paragraph, paper, index);
  // A paragraph also covers the end of the page before, when it moved here as a whole.
  const { top } = paper.area(paragraph.getBoundingClientRect());
  return {
    left: cell ? cell.left : paper.text(index).left,
    top: Math.max(top, paper.start(index)),
    cell,
  };
}

/** What takes room in a line of text. */
const isContent = (node: Node) =>
  node instanceof Text
    ? node.length > 0
    : node instanceof HTMLElement && node.matches("br:not(.ProseMirror-trailingBreak), img:not(.ProseMirror-separator), .page-field");

/**
 * The letter or picture before or after an anchor in its paragraph. After the paragraph
 * itself comes the first one in it.
 */
function neighbour(anchor: HTMLElement, paragraph: HTMLElement, side: "before" | "after") {
  const walker = document.createTreeWalker(
    paragraph, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    // Free pictures at the same place are not part of the line.
    (node) => (node !== anchor && node instanceof Element && node.matches(".float-anchor")
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  );
  walker.currentNode = side === "before" || anchor === paragraph ? anchor : lastIn(anchor);
  const step = () => (side === "before" ? walker.previousNode() : walker.nextNode());
  let node = step();
  while (node && !isContent(node)) node = step();
  if (!(node instanceof Text)) return node ? (node as HTMLElement).getBoundingClientRect() : null;
  const range = document.createRange();
  const at = side === "before" ? node.length - 1 : 0;
  range.setStart(node, at);
  range.setEnd(node, at + 1);
  return range.getBoundingClientRect();
}

function lastIn(node: Node): Node {
  let last = node;
  while (last.lastChild) last = last.lastChild;
  return last;
}

/**
 * The line of text that an anchor is in. The browser leaves an anchor at the start of a
 * paragraph where that began, even when all of its text moved to the next page.
 */
export function lineOf(anchor: HTMLElement, paper: Paper): { x: number; middle: number } {
  const paragraph = anchor.closest<HTMLElement>("p")!;
  const own = paper.area(anchor.getBoundingClientRect());
  if (neighbour(anchor, paragraph, "before")) {
    return { x: own.left, middle: (own.top + own.bottom) / 2 };
  }
  return { x: own.left, middle: lineAfter(anchor, paragraph, paper) };
}

/** Middle of the line with what follows an anchor. */
function lineAfter(anchor: HTMLElement, paragraph: HTMLElement, paper: Paper): number {
  const next = neighbour(anchor, paragraph, "after");
  if (next && next.height > 0) {
    const { top, bottom } = paper.area(next);
    return (top + bottom) / 2;
  }
  // An empty paragraph has its only line at the end.
  const css = getComputedStyle(paragraph);
  const { bottom } = paper.area(paragraph.getBoundingClientRect());
  return bottom - px(css.paddingBottom) - px(css.lineHeight) / 2;
}

/** The page that the first line of a paragraph is on. */
export const firstPageOf = (paragraph: HTMLElement, paper: Paper): number =>
  paper.pageAt(lineAfter(paragraph, paragraph, paper));

/** Word counts from the left edge of the letter before the anchor, if there is one on its line. */
function characterBefore(anchor: HTMLElement, paper: Paper, middle: number): number | null {
  const rect = neighbour(anchor, anchor.closest<HTMLElement>("p")!, "before");
  if (!rect || rect.width === 0) return null;
  const { left, top, bottom } = paper.area(rect);
  return top <= middle && bottom >= middle ? left : null;
}

/** Everything that the place of a picture can depend on. `anchor` is where it is in the text. */
export function surroundingsOf(anchor: HTMLElement, paper: Paper): Surroundings & { index: number } {
  const paragraph = anchor.closest<HTMLElement>("p")!;
  const { x, middle } = lineOf(anchor, paper);
  const index = paper.pageAt(middle);
  const { top, cell } = originOf(paragraph, paper, index);
  const css = getComputedStyle(paragraph);
  const lineHeight = px(getComputedStyle(anchor).lineHeight) || px(css.lineHeight);
  const lineTop = middle - lineHeight / 2;
  return {
    index,
    page: paper.page(index),
    text: paper.text(index),
    cell,
    odd: paper.isOdd(index),
    paragraph: top,
    // The space before a paragraph is part of its first line.
    lineTop: lineTop - top <= px(css.paddingTop) + 1 ? top : lineTop,
    lineBottom: middle + lineHeight / 2,
    character: characterBefore(anchor, paper, middle) ?? x,
  };
}
