import type { EditorView } from "@tiptap/pm/view";
import { twipsToPx } from "../../../shared/document/units";
import { useDocumentInfo } from "../../../shared/state/documentInfo";
import { effectivePage, firstPageExtra, usePageRoom } from "../../../shared/state/pageRoom";
import { estimatePages, pageAt } from "./numbers";

export interface MeasuredPages {
  count: number;
  /** Index of the page that the paragraph at a position ends on, counted from 0. */
  pageOf: (pos: number) => number;
}

/** Estimates pages from the text on the screen. Null while it is not laid out. */
export function measurePages(view: EditorView): MeasuredPages | null {
  const setup = useDocumentInfo.getState().page;
  const text = view.dom as HTMLElement;
  const box = text.getBoundingClientRect();
  const paper = text.closest(".page")?.getBoundingClientRect();
  if (!setup || !paper?.width) return null;
  const { header, firstHeader, footer } = usePageRoom.getState();
  const page = effectivePage(setup, header, footer);
  const extra = twipsToPx(firstPageExtra(setup, header, firstHeader, footer));
  const scale = twipsToPx(page.width) / paper.width;
  const y = (bottom: number) => extra + (bottom - box.top) * scale;
  const breaks = [...text.querySelectorAll(".page-break")].map((el) =>
    y(el.getBoundingClientRect().bottom),
  );
  const room = twipsToPx(page.height - page.marginTop - page.marginBottom);
  return {
    count: estimatePages(y(box.bottom), breaks, room),
    pageOf: (pos) => {
      const dom = view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement)) return 0;
      const below = parseFloat(getComputedStyle(dom).paddingBottom) || 0;
      return pageAt(y(dom.getBoundingClientRect().bottom) - below, breaks, room);
    },
  };
}
