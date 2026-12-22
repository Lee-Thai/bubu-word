import { create } from "zustand";
import type { DocxBlock, HeaderFooter, PageSetup, Pages, Region } from "../../ipc/types";
import { withHeader } from "../document/headers";
import { useDocumentInfo } from "./documentInfo";
import { useEditorBridge } from "./editorBridge";
import { usePageRoom } from "./pageRoom";
import { pagesOf } from "../document/page";
import { useUi } from "./ui";

export interface RegionRef {
  region: Region;
  pages: Pages;
}

/** With the index of the page where it is edited. All pages of its kind show the same. */
export interface RegionPlace extends RegionRef {
  index: number;
}

interface RegionState {
  /** The header or footer that is being edited, instead of the text. */
  active: RegionPlace | null;
  /** Its content, or null while nothing has changed. */
  read: (() => DocxBlock[] | null) | null;
}

export const useRegion = create<RegionState>(() => ({ active: null, read: null }));

/** All headers and footers, with what is being typed right now. */
export function currentHeaders(): HeaderFooter[] {
  const { headers } = useDocumentInfo.getState();
  const { active, read } = useRegion.getState();
  const blocks = active && read?.();
  return blocks ? withHeader(headers, active.region, active.pages, blocks) : headers;
}

/** Marks a change that was already reported while it was typed. */
export const REPORTED = "reported";

/** Stores what was typed in the document, as one step to undo. */
function commit() {
  const headers = currentHeaders();
  if (headers !== useDocumentInfo.getState().headers) {
    useEditorBridge.getState().body?.chain().setMeta(REPORTED, true).setLayout({ headers }).run();
  }
}

/** The page closest to `from` that has this kind of header, or `from` when there is none. */
function nearest(pages: Pages, from: number): number {
  const { page, evenAndOdd } = useDocumentInfo.getState();
  const count = usePageRoom.getState().pages.length;
  if (!page) return from;
  const fits = (i: number) => i >= 0 && i < count && pagesOf(i, page, evenAndOdd) === pages;
  for (let away = 0; away < count; away++) {
    if (fits(from + away)) return from + away;
    if (fits(from - away)) return from - away;
  }
  return from;
}

/** Edits a header or footer, on the page that is on the screen unless told otherwise. */
export function enterRegion(region: Region, pages?: Pages, index?: number) {
  const { page, evenAndOdd } = useDocumentInfo.getState();
  const from = index ?? useEditorBridge.getState().visiblePage?.() ?? 0;
  const own = page ? pagesOf(from, page, evenAndOdd) : "default";
  commit();
  useRegion.setState({
    active: { region, pages: pages ?? own, index: pages ? nearest(pages, from) : from },
  });
  useUi.getState().setTab("region");
}

export function leaveRegion() {
  if (!useRegion.getState().active) return;
  commit();
  useRegion.setState({ active: null, read: null });
  const { tab, setTab } = useUi.getState();
  if (tab === "region") setTab("layout");
}

export interface Layout {
  page: PageSetup;
  headers: HeaderFooter[];
}

/** Changes the page or the headers. Can be undone. */
export function changeLayout(change: (now: Layout) => Partial<Layout>) {
  const { body } = useEditorBridge.getState();
  const { page } = useDocumentInfo.getState();
  if (body && page) body.commands.setLayout(change({ page, headers: currentHeaders() }));
}
