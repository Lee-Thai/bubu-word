import { useEffect } from "react";
import type { Editor } from "@tiptap/react";
import type { PageSetup } from "../../../ipc/types";
import { usePageRoom } from "../../../shared/state/pageRoom";
import { measurePages } from "./measure";

/** Measuring on every key would slow typing down. */
const DELAY = 300;

/**
 * Keeps the estimated number of pages up to date. `page` is the effective one,
 * with `extra` twips less room on the first page.
 */
export function usePageCount(editor: Editor | null, page: PageSetup, extra: number) {
  useEffect(() => {
    if (!editor) return;
    const text = editor.view.dom;
    let timer = 0;
    const count = () => {
      const pages = measurePages(editor.view);
      if (pages) usePageRoom.getState().set({ count: pages.count });
    };
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(count, DELAY);
    });
    observer.observe(text);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [editor, page, extra]);
}
