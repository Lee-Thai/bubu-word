import type { EditorView } from "@tiptap/pm/view";

/**
 * Takes the focus and leaves every scroll position as it was. WebKit scrolls to where
 * the cursor was before, even when asked not to (`preventScroll`).
 */
export function focusInPlace(view: EditorView) {
  const before: [Element, number, number][] = [];
  for (let el = view.dom.parentElement; el; el = el.parentElement) {
    before.push([el, el.scrollTop, el.scrollLeft]);
  }
  view.focus();
  for (const [el, top, left] of before) {
    if (el.scrollTop !== top) el.scrollTop = top;
    if (el.scrollLeft !== left) el.scrollLeft = left;
  }
}
