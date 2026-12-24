import type { Node } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

/** Whether the line with the cursor is in the window. */
export function cursorInSight(view: EditorView): boolean {
  const area = view.dom.closest(".app-canvas")?.getBoundingClientRect();
  if (!area) return true;
  const { top, bottom } = view.coordsAtPos(view.state.selection.head, 1);
  const middle = (top + bottom) / 2;
  return middle >= area.top && middle <= area.bottom;
}

const waiting = new WeakMap<EditorView, CursorScroll>();

/** For the editor: true when it must not scroll to the cursor yet. */
export const holdsScroll = (view: EditorView) => waiting.get(view)?.hold() ?? false;

/**
 * Scrolls to the cursor only once pages fit the text. Until then a new paragraph at the
 * end of a page that ends early is below the gap, and scrolling there would leave the
 * window behind on the next page.
 */
export class CursorScroll {
  /** The text that pages were made for. */
  private laid: Node | null = null;
  private wanted = false;

  constructor(private readonly view: EditorView) {
    waiting.set(view, this);
  }

  hold(): boolean {
    if (!this.laid || this.laid === this.view.state.doc) return false;
    this.wanted = true;
    return !cursorInSight(this.view);
  }

  /** Pages now fit this text. */
  fits(doc: Node) {
    this.laid = doc;
  }

  /** Does the scrolling that was held. */
  release() {
    const { view, wanted } = this;
    this.wanted = false;
    if (!wanted || view.isDestroyed || cursorInSight(view)) return;
    // Also when no pages could be made, so that it is not held again.
    this.laid = view.state.doc;
    view.dispatch(view.state.tr.scrollIntoView().setMeta("addToHistory", false));
  }

  destroy() {
    waiting.delete(this.view);
  }
}
