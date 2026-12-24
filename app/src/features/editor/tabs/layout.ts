import type { TabLeader } from "../../../ipc/types";
import { effectiveTabs, nextStop } from "../../../shared/document/tabs";
import { twipsToPx } from "../../../shared/document/units";

/** How one tab is drawn: `tab-size` takes it to a place, counted from the start of the line. */
export interface TabLook {
  size: number;
  /** Space after it, for places that `tab-size` cannot reach. */
  room: number;
  leader: TabLeader | null;
}

/** Browsers go one stop further if there is less room than this, in parts of the font size. */
const LEAST = 0.3;
/** Keeps text that ends at the right margin from wrapping because of rounding. */
const SLACK = 0.1;
/** Moving a tab can wrap lines differently, which moves others. */
const ROUNDS = 4;

const px = (twips: number) => twipsToPx(twips);
const twips = (pixels: number) => pixels / twipsToPx(1);

interface Tab {
  span: HTMLElement;
  range: Range;
  /** Width of the text up to the next tab or line break. */
  after: number;
  /** The part of it before the decimal comma. */
  whole: number;
  least: number;
  look: TabLook | null;
}

interface Line {
  paragraph: HTMLElement;
  tabs: Tab[];
  stops: ReturnType<typeof effectiveTabs>;
  start: Range;
  left: number;
  indent: number;
  aligned: boolean;
}

const overlap = (a: DOMRect, b: DOMRect) => a.top < b.bottom && b.top < a.bottom;

function rangeOf(node: Node, from = 0, to = node.nodeValue?.length ?? 0) {
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  return range;
}

const widthOf = (target: Range | Element, scale: number) =>
  [...target.getClientRects()].reduce((sum, rect) => sum + rect.width, 0) / scale;

/** Text, pictures and breaks of a paragraph, in order. */
function read(paragraph: HTMLElement, scale: number): Line | null {
  const tabs: Tab[] = [];
  let open = false;
  let comma = false;
  let first: Range | null = null;
  const add = (width: number, whole = width) => {
    const tab = tabs[tabs.length - 1];
    if (!open || !tab) return;
    tab.after += width;
    if (!comma) tab.whole += whole;
  };
  const visit = (node: Node) => {
    if (node instanceof Text) {
      const text = node.data;
      let from = 0;
      const span = node.parentElement!.closest<HTMLElement>(".tab");
      if (span && text.startsWith("\t")) {
        const range = rangeOf(node, 0, 1);
        const least = parseFloat(getComputedStyle(span).fontSize) * LEAST;
        tabs.push({ span, range, after: 0, whole: 0, least, look: null });
        first ??= range;
        open = true;
        comma = false;
        from = 1;
      }
      if (from === text.length) return;
      const range = rangeOf(node, from);
      first ??= range;
      if (!open) return;
      const at = comma ? -1 : text.indexOf(",", from);
      add(widthOf(range, scale), at < 0 ? undefined : widthOf(rangeOf(node, from, at), scale));
      comma ||= at >= 0;
    } else if (node instanceof HTMLElement) {
      if (node.matches(".float-anchor")) return;
      if (node.matches("br, .page-break")) open = false;
      else if (node.matches("img, .page-field, .opaque-inline, .doc-shape")) add(widthOf(node, scale));
      else node.childNodes.forEach(visit);
    }
  };
  paragraph.childNodes.forEach(visit);
  if (tabs.length === 0 || !first) return null;
  const { marginLeft, textIndent, textAlign } = getComputedStyle(paragraph);
  return {
    paragraph,
    tabs,
    stops: effectiveTabs(JSON.parse(paragraph.dataset.p ?? "{}")),
    start: first,
    left: parseFloat(marginLeft) || 0,
    indent: parseFloat(textIndent) || 0,
    aligned: textAlign === "center" || textAlign === "right",
  };
}

/** Browsers stop at every multiple of `tab-size`, also left of the indent, where `x` is < 0. */
function reach(x: number, end: number, least: number) {
  if (end > 0) return { size: end, room: 0 };
  if (end === 0) return { size: 10_000, room: 0 };
  let stop = end * Math.floor(x / end);
  if (stop - x < least) stop -= end;
  return { size: -end, room: Math.max(0, end - stop) };
}

const same = (a: TabLook, b: TabLook) =>
  Math.abs(a.size - b.size) < 0.05 && Math.abs(a.room - b.room) < 0.05 && a.leader === b.leader;

/** Finds the place of every tab in a paragraph. Returns those that changed. */
function place({ paragraph, tabs, stops, start, left, indent, aligned }: Line, scale: number) {
  const changed: Tab[] = [];
  // Padding of a paragraph is only above and below the text.
  const { left: outer, width: whole } = paragraph.getBoundingClientRect();
  // The border is what the section leaves free at the sides. See `pages/sides.ts`.
  const { borderLeftWidth, borderRightWidth } = getComputedStyle(paragraph);
  const [side, other] = [borderLeftWidth, borderRightWidth].map((w) => (parseFloat(w) || 0) * scale);
  const [edge, width] = [outer + side, whole - side - other];
  const firstLine = start.getBoundingClientRect();
  let before: { rect: DOMRect; end: number } | null = null;
  for (const tab of tabs) {
    const rect = tab.range.getBoundingClientRect();
    const inFirst = overlap(rect, firstLine);
    // The browser counts from the start of the text in a centered line.
    const shift = aligned && inFirst ? firstLine.left - edge - indent * scale : 0;
    const x: number =
      before && overlap(before.rect, rect)
        ? before.end
        : (rect.left - edge - shift) / scale;
    const hanging = inFirst && indent < 0 && x < 0 ? twips(left) : null;
    const stop = nextStop(twips(x + left) + 0.5, stops, hanging);
    let end = px(stop.pos) - left;
    if (stop.align === "right") end -= tab.after + SLACK;
    if (stop.align === "center") end -= tab.after / 2;
    if (stop.align === "decimal") end -= tab.whole;
    // Text that would end outside of the margin ends at it. Left stops may go further.
    if (stop.align !== "left") end = Math.min(end, width / scale - tab.after - SLACK);
    end = Math.max(end, x + tab.least);
    const look = { ...reach(x, end, tab.least), leader: stop.leader ?? null };
    if (!tab.look || !same(tab.look, look)) {
      tab.look = look;
      changed.push(tab);
    }
    before = { rect, end: end + tab.after };
  }
  return changed;
}

/**
 * Measures paragraphs and moves their tabs to the right places. Everything is read before
 * anything is written, so that long documents are laid out only a few times.
 */
export function layOutTabs(
  paragraphs: Iterable<HTMLElement>,
  scale: number,
  draw: (span: HTMLElement, look: TabLook) => void,
) {
  let lines = [...paragraphs].flatMap((p) => read(p, scale) ?? []);
  for (let round = 0; round < ROUNDS && lines.length > 0; round++) {
    const changes = lines.map((line) => place(line, scale));
    lines = lines.filter((_, i) => changes[i].length > 0);
    for (const { span, look } of changes.flat()) draw(span, look!);
  }
}

export function tabCss({ size, room, leader }: TabLook): Record<string, string> {
  return {
    "tab-size": `${+size.toFixed(3)}px`,
    "padding-right": `${+room.toFixed(3)}px`,
    background: leader ? `var(--leader-${leader})` : "none",
  };
}

/** Screen pixels per CSS pixel of a page that is zoomed. */
export function pageScale(element: Element): number {
  const paper = element.closest<HTMLElement>(".page");
  const width = paper ? parseFloat(paper.style.width) : 0;
  return width > 0 ? paper!.getBoundingClientRect().width / width : 0;
}
