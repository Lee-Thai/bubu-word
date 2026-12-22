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

interface RegionState {
  /** The header or footer that is being edited, instead of the text. */
  active: RegionRef | null;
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

/** The header or footer that the page shows: that of the first or of the last page. */
export function shownPages(region: Region): Pages {
  const { page, evenAndOdd } = useDocumentInfo.getState();
  const index = region === "header" ? 0 : usePageRoom.getState().count - 1;
  return page ? pagesOf(index, page, evenAndOdd) : "default";
}

export function enterRegion(region: Region, pages: Pages = shownPages(region)) {
  commit();
  useRegion.setState({ active: { region, pages } });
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
