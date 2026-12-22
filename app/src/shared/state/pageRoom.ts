import { create } from "zustand";
import type { Area, FlowPage } from "../../ipc/layout";
import type { PageSetup } from "../../ipc/types";
import { MIN_TEXT } from "../document/page";

/** What only the laid out page can tell. */
interface PageRoom {
  /** Heights of the tallest header and footer, in twips. */
  header: number;
  /** Height of the header on the first page, if it has its own. */
  firstHeader: number;
  footer: number;
  /** All pages. There is always at least one. */
  pages: FlowPage[];
  /** The room of pictures that stand freely on the pages. */
  floats: Area[];
  /** Index of the page with the cursor, or of the one in view when that is elsewhere. */
  current: number;
  set: (room: Partial<Omit<PageRoom, "set">>) => void;
}

export const ONE_PAGE: FlowPage[] = [
  { start: { block: 0, line: 0 }, used: 0, header: 0, divided: false, cuts: [] },
];

export const usePageRoom = create<PageRoom>((set) => ({
  header: 0,
  firstHeader: 0,
  footer: 0,
  pages: ONE_PAGE,
  floats: [],
  current: 0,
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
