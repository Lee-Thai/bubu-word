import { useEffect } from "react";
import type { Editor } from "@tiptap/react";
import type { PageSetup } from "../../../ipc/types";
import { twipsToPx } from "../../../shared/document/units";
import { usePageRoom } from "../../../shared/state/pageRoom";
import { estimatePages } from "./numbers";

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
      const box = text.getBoundingClientRect();
      const paper = text.closest(".page")?.getBoundingClientRect();
      if (!paper?.width) return;
      const scale = twipsToPx(page.width) / paper.width;
      const breaks = [...text.querySelectorAll(".page-break")].map(
        (el) => twipsToPx(extra) + (el.getBoundingClientRect().bottom - box.top) * scale,
      );
      const room = twipsToPx(page.height - page.marginTop - page.marginBottom);
      usePageRoom.getState().set({ count: estimatePages(twipsToPx(extra) + box.height * scale, breaks, room) });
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
