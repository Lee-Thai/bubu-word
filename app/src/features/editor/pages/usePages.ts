import { useEffect, useRef, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { PageSetup } from "../../../ipc/types";
import { pageAt, pageBoxes } from "../../../shared/document/pageBoxes";
import { ONE_PAGE, usePageRoom } from "../../../shared/state/pageRoom";
import { pageScale } from "../tabs/layout";
import { followPages } from "../toc/update";
import { PageLayout } from "./layout";
import { cursorInSight } from "./scroll";

/**
 * Index of the page to name in the status bar: the one with the cursor, or as in Word the
 * one in the middle of the window once the cursor is scrolled away.
 */
function shownPage({ view, state }: Editor, layout: PageLayout): number {
  const area = view.dom.closest(".app-canvas")?.getBoundingClientRect();
  if (!area) return 0;
  if (!cursorInSight(view)) return layout.pageAtHeight((area.top + area.bottom) / 2);
  const { top, bottom } = view.coordsAtPos(state.selection.head, 1);
  return layout.pageAtHeight((top + bottom) / 2);
}

/**
 * Keeps the pages of the text up to date. `page` has its effective margins, and `extra`
 * twips less room on the first page.
 */
export function usePages(
  editor: Editor | null,
  page: PageSetup,
  extra: number,
  holes: RefObject<HTMLElement | null>,
  repeats: RefObject<HTMLElement | null>,
): RefObject<PageLayout | null> {
  const layout = useRef<PageLayout | null>(null);

  useEffect(() => {
    if (!editor || !holes.current || !repeats.current) return;
    const { view } = editor;
    const own = new PageLayout(view, holes.current, repeats.current, () => followPages(view));
    layout.current = own;
    const { set } = usePageRoom.getState();
    set({ pages: ONE_PAGE, current: 0, floats: [] });
    // Also after pictures and fonts are there.
    const observer = new ResizeObserver(own.request);
    observer.observe(view.dom);
    let timer = 0;
    const follow = () => {
      timer ||= window.setTimeout(() => {
        timer = 0;
        if (!editor.isDestroyed) set({ current: shownPage(editor, own) });
      }, 50);
    };
    editor.on("update", own.request);
    editor.on("transaction", follow);
    // Scrolling does not bubble.
    document.addEventListener("scroll", follow, true);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      editor.off("update", own.request);
      editor.off("transaction", follow);
      document.removeEventListener("scroll", follow, true);
      own.destroy();
      layout.current = null;
    };
  }, [editor, holes, repeats]);

  useEffect(() => layout.current?.setPage(page, extra), [editor, page, extra]);
  return layout;
}

/** Index of the page in the middle of the window. */
export function visiblePage(editor: Editor, page: PageSetup, extra: number): number {
  const paper = editor.view.dom.closest(".page");
  const scale = paper ? pageScale(paper) : 0;
  if (!paper || scale === 0) return 0;
  const boxes = pageBoxes(page, extra, usePageRoom.getState().pages.length);
  return pageAt(boxes, (window.innerHeight / 2 - paper.getBoundingClientRect().top) / scale);
}
