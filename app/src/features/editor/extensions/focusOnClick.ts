import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/** Takes the focus and leaves every scroll position as it was. */
function focusInPlace(view: EditorView) {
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

/**
 * When a click gives the focus back to the page, WebKit scrolls to where the
 * cursor was before, away from the place of the click. It does so even when asked
 * not to (`preventScroll`), so the page is put back by hand.
 */
export const FocusOnClick = Extension.create({
  name: "focusOnClick",
  // Before other plugins handle the mouse.
  priority: 1300,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            mousedown(view) {
              if (!view.hasFocus()) focusInPlace(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});
