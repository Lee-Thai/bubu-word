import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { FloatPlace, FloatPosition } from "../../../ipc/types";
import { EMU_PER_PX, type ImageAttrs } from "../../../shared/document/images";
import type { Handle, Size } from "../images/geometry";
import { floatOf, floatViewOf, placeFloat } from "./box";
import { type Paper, paperOf } from "./paper";
import { firstPageOf, lineOf, originOf } from "./surroundings";

const emu = (px: number) => Math.round(px * EMU_PER_PX);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Word leaves room between the numbers, too. */
const ORDER_STEP = 1024;
const FIRST_ORDER = 251_658_240;
const MOST = 2 ** 32 - 1;

/** A number for a picture above or below all others. */
export function orderBeyond(doc: Node, side: "top" | "bottom"): number {
  const orders: number[] = [];
  doc.descendants((node) => {
    const attrs = floatOf(node);
    if (attrs) orders.push(attrs.float.order);
  });
  if (orders.length === 0) return FIRST_ORDER;
  return side === "top"
    ? Math.min(MOST, Math.max(...orders) + ORDER_STEP)
    : Math.max(0, Math.min(...orders) - ORDER_STEP);
}

const from = (reference: FloatPosition["from"], px: number): FloatPosition => ({
  from: reference,
  offset: emu(px),
});

/** Positions like those that Word writes after a picture was dragged. */
export function positionsAt(paragraph: HTMLElement, paper: Paper, index: number, x: number, y: number) {
  const origin = originOf(paragraph, paper, index);
  return { x: from("column", x - origin.left), y: from("paragraph", y - origin.top) };
}

interface Spot {
  /** Position in the text. */
  pos: number;
  paragraph: HTMLElement;
}

/** The text next to a place on a page, so that the picture stays with it from now on. */
function spotAt(view: EditorView, paper: Paper, index: number, x: number, y: number): Spot | null {
  const { bottom: end } = paper.text(index);
  const start = paper.start(index);
  let best: (Spot & { rank: number; top: number }) | null = null;
  view.state.doc.descendants((node, before) => {
    // Tables of contents are written anew when the text changes.
    if (node.type.name === "toc") return false;
    if (!node.isTextblock) return true;
    const dom = view.nodeDOM(before);
    if (!(dom instanceof HTMLElement)) return false;
    const { top, bottom } = paper.area(dom.getBoundingClientRect());
    if (bottom <= start + 1 || top >= end) return false;
    // One that moved to the next page as a whole still covers the end of this one.
    if (firstPageOf(dom, paper) > index) return false;
    const cell = dom.closest("td, th");
    const beside = cell ? paper.area(cell.getBoundingClientRect()) : null;
    const table = cell && paper.area(cell.closest("table")!.getBoundingClientRect());
    // Next to a table, the cell at its edge is the closest.
    const across = table ? clamp(x, table.left + 1, table.right - 1) : x;
    const inside = !beside || (across >= beside.left && across < beside.right);
    // Text above the picture comes before text below it, and its own cell before others.
    const above = Math.max(top, start) <= y + 1;
    const rank = (above ? 2 : 0) + (inside ? 1 : 0);
    const better =
      !best || rank > best.rank || (rank === best.rank && (above ? top >= best.top : top < best.top));
    if (better) best = { rank, top, pos: before + 1, paragraph: dom };
    return false;
  });
  const found = best as (Spot & { top: number }) | null;
  if (!found || found.top >= start) return found;
  // It started on a page before this one.
  const { left } = found.paragraph.getBoundingClientRect();
  const sheets = view.dom.closest(".page")!.getBoundingClientRect();
  const at = view.posAtCoords({ left: left + 1, top: sheets.top + (start + 4) * paper.scale });
  const $at = at && view.state.doc.resolve(at.pos);
  const inIt = $at?.parent.isTextblock && $at.start() === found.pos;
  // One letter further, because a place between two lines belongs to the first of them.
  return inIt ? { ...found, pos: Math.min(at!.pos + 1, $at!.end()) } : found;
}

/**
 * Moves the picture at `pos` to a place on the pages. With `follow`, it then belongs to the
 * text next to it.
 */
export function moveFloat(view: EditorView, pos: number, x: number, y: number, follow: boolean) {
  const paper = paperOf(view);
  const { doc, tr } = view.state;
  const node = doc.nodeAt(pos);
  if (!paper || !node?.attrs.float) return;
  const attrs = node.attrs as ImageAttrs;
  const [width, height] = [attrs.width / EMU_PER_PX, attrs.height / EMU_PER_PX];
  const index = paper.pageAt(y + height / 2);
  const page = paper.page(index);
  // Half of it stays on the paper, so that it can be found again.
  const left = clamp(x, page.left - width / 2, page.right - width / 2);
  const top = clamp(y, page.top - height / 2, page.bottom - height / 2);

  const $pos = doc.resolve(pos);
  const own = view.nodeDOM($pos.before());
  const spot = follow ? spotAt(view, paper, index, left + width / 2, top) : null;
  const paragraph = spot?.paragraph ?? own;
  if (!(paragraph instanceof HTMLElement)) return;
  const float: FloatPlace = { ...attrs.float!, ...positionsAt(paragraph, paper, index, left, top) };
  let at = pos;
  const anchorPage = () => paper.pageAt(lineOf(view.nodeDOM(pos) as HTMLElement, paper).middle);
  if (spot && (spot.paragraph !== own || anchorPage() !== index)) {
    tr.delete(pos, pos + 1);
    at = tr.mapping.map(spot.pos);
    tr.insert(at, node.type.create({ ...attrs, float }));
  } else {
    tr.setNodeMarkup(pos, undefined, { ...attrs, float });
  }
  const level = floatViewOf(view.nodeDOM(pos))?.box.style.zIndex;
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)));

  // The next layout does this, too, but long documents take a moment.
  const image = floatViewOf(view.nodeDOM(at));
  const area = { left, top, right: left + width, bottom: top + height };
  if (image) placeFloat(image, area, paper.area(image.dom.getBoundingClientRect()), page, Number(level) || 0);
}

/** How far the top left corner moves when a handle on its side is dragged. */
export const cornerShift = (before: Size, after: Size, handle: Handle) => ({
  x: handle.includes("w") ? before.width - after.width : 0,
  y: handle.includes("n") ? before.height - after.height : 0,
});

/** The same place, with another corner. What is aligned stays aligned. */
export function shifted(float: FloatPlace, by: { x: number; y: number }): FloatPlace {
  const move = (position: FloatPosition, distance: number) =>
    position.align || distance === 0
      ? position
      : { ...position, offset: Math.round(position.offset + distance) };
  return { ...float, x: move(float.x, by.x), y: move(float.y, by.y) };
}
