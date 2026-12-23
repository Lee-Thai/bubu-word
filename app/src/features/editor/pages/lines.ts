/** What a part of a line needs to know about the element around it. */
interface Around {
  lineHeight: number;
  /** How far super- and subscript are moved away from the line. */
  shift: number;
}

interface Line {
  top: number;
  bottom: number;
  center: number;
  right: number;
  least: number;
}

/** Share of the font size below the middle of a line that a picture does not cover. */
const BELOW = 0.3;

function aroundOf(element: Element, outer?: Around): Around {
  const { lineHeight, position, top } = getComputedStyle(element);
  const shift = position === "relative" ? parseFloat(top) || 0 : 0;
  return {
    lineHeight: parseFloat(lineHeight) || outer?.lineHeight || 0,
    shift: (outer?.shift ?? 0) + (outer ? shift : 0),
  };
}

/** Pictures the editor adds only for the cursor, and those that stand freely on the page. */
const HELPERS = "img.ProseMirror-separator, .float-anchor";

/**
 * Heights of the lines in a paragraph, without the space around it. Page breaks divide
 * them. This works wherever the lines are, also when the paragraph is on two pages.
 */
export function measureLines(paragraph: HTMLElement, scale: number): number[][] {
  const base = aroundOf(paragraph);
  const fontSize = parseFloat(getComputedStyle(paragraph).fontSize) || 0;
  const parts: number[][] = [[]];
  let line: Line | null = null;
  let broken = false;

  const finish = () => {
    if (line) parts[parts.length - 1].push(Math.max(line.bottom - line.top, base.lineHeight));
    line = null;
  };
  const add = (top: number, bottom: number, left: number, right: number, least: number) => {
    const center = (top + bottom) / 2;
    const next =
      !line ||
      broken ||
      top >= line.bottom ||
      // Lines can overlap when their distance is smaller than the letters.
      (left < line.right - 1 && center > line.center + 0.3 * Math.min(least, line.least));
    broken = false;
    if (next) {
      finish();
      line = { top, bottom, center, right, least };
      return;
    }
    line!.top = Math.min(line!.top, top);
    line!.bottom = Math.max(line!.bottom, bottom);
    line!.right = Math.max(line!.right, right);
    line!.least = Math.min(line!.least, least);
  };
  const addText = (rects: DOMRectList, { lineHeight, shift }: Around) => {
    for (const rect of rects) {
      if (rect.height === 0) continue;
      const center = (rect.top + rect.bottom) / 2 / scale - shift;
      add(
        center - lineHeight / 2, center + lineHeight / 2,
        rect.left / scale, rect.right / scale, lineHeight,
      );
    }
  };
  const visit = (node: Node, around: Around) => {
    if (node instanceof Text) {
      if (!node.data) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      addText(range.getClientRects(), around);
    } else if (node instanceof HTMLElement && !node.matches(HELPERS)) {
      if (node.matches(".page-break")) {
        // The break is at the end of a line, or has one of its own.
        if (!line || broken) add(0, base.lineHeight, 0, 0, base.lineHeight);
        finish();
        parts.push([]);
        broken = false;
      } else if (node.matches("br")) {
        const rects = node.getClientRects();
        const shown = getComputedStyle(node).display !== "none";
        if (rects.length > 0) addText(rects, aroundOf(node, around));
        else if (shown && (!line || broken)) add(0, base.lineHeight, 0, 0, base.lineHeight);
        broken = shown;
      } else if (node.matches("img, .doc-shape")) {
        const rect = node.getBoundingClientRect();
        const bottom = rect.bottom / scale + BELOW * fontSize;
        add(rect.top / scale, bottom, rect.left / scale, rect.right / scale, base.lineHeight);
      } else {
        const inner = aroundOf(node, around);
        if (node.firstChild) node.childNodes.forEach((child) => visit(child, inner));
        else addText(node.getClientRects(), inner);
      }
    }
  };
  paragraph.childNodes.forEach((child) => visit(child, base));
  finish();
  if (parts.length === 1 && parts[0].length === 0) parts[0].push(base.lineHeight);
  return parts;
}

/** Spreads what the lines miss of the height that the browser gave them. */
export function fitLines(parts: number[][], height: number): number[][] {
  const lines = parts.flat();
  const missing = (height - lines.reduce((sum, h) => sum + h, 0)) / lines.length;
  if (!lines.length || Math.abs(missing) < 0.001) return parts;
  return parts.map((part) => part.map((h) => h + missing));
}
