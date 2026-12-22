import type { EditorView } from "@tiptap/pm/view";
import type { ImageView } from "../images/view";
import { floatsIn } from "./arrange";

const holds = ({ left, top, right, bottom }: DOMRect, x: number, y: number) =>
  x >= left && x <= right && y >= top && y <= bottom;

/** Whether a letter is at a point of the window. */
function isText(x: number, y: number): boolean {
  const range = document.caretRangeFromPoint?.(x, y);
  const node = range?.startContainer;
  if (!range || !(node instanceof Text)) return false;
  range.setStart(node, Math.max(0, range.startOffset - 1));
  range.setEnd(node, Math.min(node.length, range.endOffset + 1));
  return [...range.getClientRects()].some((rect) => holds(rect, x, y));
}

/**
 * The picture behind the text at a point. The text above it gets all clicks, so that one
 * between the letters has to look for it.
 */
export function pictureBehind(view: EditorView, x: number, y: number): ImageView | null {
  if (!view.editable) return null;
  const hit = floatsIn(view).filter(
    ({ image, attrs }) => attrs.float!.behind && holds(image.box.getBoundingClientRect(), x, y),
  );
  if (hit.length === 0 || isText(x, y)) return null;
  const top = hit.reduce((a, b) => (b.attrs.float!.order >= a.attrs.float!.order ? b : a));
  return top.image;
}
