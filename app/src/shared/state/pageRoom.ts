import { create } from "zustand";
import type { Area, FlowPage } from "../../ipc/layout";
import type { RegionHeights } from "../document/pageBoxes";

/** What only the laid out page can tell. */
interface PageRoom {
  /** What the headers and footers of every section take. */
  regions: RegionHeights[];
  /** All pages. There is always at least one. */
  pages: FlowPage[];
  /** The room of pictures that stand freely on the pages. */
  floats: Area[];
  /** Index of the page with the cursor, or of the one in view when that is elsewhere. */
  current: number;
  set: (room: Partial<Omit<PageRoom, "set">>) => void;
}

export const ONE_PAGE: FlowPage[] = [
  { start: { block: 0, line: 0 }, section: 0, first: true, used: 0, header: 0, above: 0, divided: false, cuts: [] },
];

export const usePageRoom = create<PageRoom>((set) => ({
  regions: [],
  pages: ONE_PAGE,
  floats: [],
  current: 0,
  set,
}));
