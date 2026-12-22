import { create } from "zustand";
import type { PageSetup } from "../../ipc/types";
import { MIN_TEXT } from "../document/page";

/** What only the laid out page can tell. */
interface PageRoom {
  /** Heights of the tallest header and footer, in twips. */
  header: number;
  /** Height of the header on the first page, if it has its own. */
  firstHeader: number;
  footer: number;
  /** Estimated, until pages are really laid out (phase 3). */
  count: number;
  set: (room: Partial<Pick<PageRoom, "header" | "firstHeader" | "footer" | "count">>) => void;
}

export const usePageRoom = create<PageRoom>((set) => ({
  header: 0,
  firstHeader: 0,
  footer: 0,
  count: 1,
  set,
}));

/**
 * The margins around the text. As in Word, a header or footer that does not fit into its
 * margin pushes the text away. The gutter is part of the left margin.
 */
export function effectivePage(page: PageSetup, header: number, footer: number): PageSetup {
  const limit = page.height - MIN_TEXT;
  const marginTop = Math.min(limit, Math.max(page.marginTop, page.headerDistance + header));
  const marginBottom = Math.min(
    Math.max(0, limit - marginTop),
    Math.max(page.marginBottom, page.footerDistance + footer),
  );
  return {
    ...page,
    marginTop: Math.ceil(marginTop),
    marginBottom: Math.ceil(marginBottom),
    marginLeft: page.marginLeft + page.gutter,
    gutter: 0,
  };
}

/** How much lower the text starts on the first page, because only its header is so tall. */
export const firstPageExtra = (page: PageSetup, header: number, firstHeader: number, footer: number) =>
  Math.max(
    0,
    effectivePage(page, firstHeader, footer).marginTop - effectivePage(page, header, footer).marginTop,
  );
