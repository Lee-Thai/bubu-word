import type { EditorState } from "@tiptap/pm/state";
import { create } from "zustand";
import type { DocxBlock, Pages, Region, Section } from "../../ipc/types";
import { findHeader, headerLine } from "../document/headers";
import {
  firstWithSameHeaders,
  headersOf,
  ownerOf,
  sectionAt,
  sectionSpots,
  selectedSections,
  withLayout,
  withOwnHeader,
} from "../document/sections";
import { pageBoxes, sectionLayouts } from "../document/pageBoxes";
import { useDocumentInfo } from "./documentInfo";
import { useEditorBridge } from "./editorBridge";
import { usePageRoom } from "./pageRoom";
import { useUi } from "./ui";

export interface RegionRef {
  region: Region;
  pages: Pages;
}

/** With the index of the page where it is edited. All pages of its kind show the same. */
export interface RegionPlace extends RegionRef {
  index: number;
  /** Index of the section of that page. */
  section: number;
  /** Index of the section that the header belongs to, which can be one before it. */
  owner: number;
}

interface RegionState {
  /** The header or footer that is being edited, instead of the text. */
  active: RegionPlace | null;
  /** Its content, or null while nothing has changed. */
  read: (() => DocxBlock[] | null) | null;
}

export const useRegion = create<RegionState>(() => ({ active: null, read: null }));

/** All sections, with what is being typed into a header right now. */
export function currentSections(): Section[] {
  const { sections } = useDocumentInfo.getState();
  const { active, read } = useRegion.getState();
  const blocks = active && read?.();
  if (!blocks) return sections;
  const { region, pages, owner } = active;
  const old = findHeader(sections[owner].headers, region, pages);
  return withOwnHeader(sections, owner, active, {
    ...(old?.part && { part: old.part }), region, pages, blocks,
  });
}

/** Tells everybody about the sections of the text, and which one the cursor is in. */
export function followSections({ doc, selection }: EditorState) {
  const spots = sectionSpots(doc);
  const info = useDocumentInfo.getState();
  let { active } = useRegion.getState();
  const unchanged =
    spots.length === info.sections.length &&
    spots.every((s, i) => s.page === info.sections[i].page && s.headers === info.sections[i].headers);
  const sections = unchanged
    ? info.sections
    : spots.map(({ page, headers }): Section => ({ page, headers }));
  const section = Math.min(active?.section ?? sectionAt(spots, selection.head), spots.length - 1);
  if (active && !unchanged) {
    // Undo can bring a break or a header back, or take it away.
    const owner = ownerOf(sections, section, active.region, active.pages) ?? 0;
    if (owner !== active.owner || section !== active.section) {
      active = { ...active, section, owner };
      useRegion.setState({ active });
    }
  }
  if (unchanged && section === info.section) return;
  const { page } = sections[section];
  useDocumentInfo.setState({ sections, section, page, headers: headersOf(sections, section) });
}

function edit(active: RegionPlace | null, clear = false) {
  useRegion.setState(clear ? { active, read: null } : { active });
  const { body } = useEditorBridge.getState();
  if (body) followSections(body.state);
}

/** Marks a change that was already reported while it was typed. */
export const REPORTED = "reported";

/** Stores what was typed in the document, as one step to undo. */
function commit() {
  const sections = currentSections();
  if (sections !== useDocumentInfo.getState().sections) {
    useEditorBridge.getState().body?.chain().setMeta(REPORTED, true).setSections(sections).run();
  }
}

/** Which section and header every page has. */
function pagesNow() {
  const { sections, evenAndOdd } = useDocumentInfo.getState();
  const { pages } = usePageRoom.getState();
  return sections.length > 0 ? pageBoxes(sectionLayouts(sections), pages, evenAndOdd) : [];
}

/**
 * The page closest to `from` that has this kind of header, or `from` when there is none.
 * Pages of the same section come first.
 */
function nearest(pages: Pages, from: number): number {
  const all = pagesNow();
  const own = all[from]?.section;
  for (const same of [true, false]) {
    const fits = (i: number) => all[i]?.pages === pages && (!same || all[i].section === own);
    for (let away = 0; away < all.length; away++) {
      if (fits(from + away)) return from + away;
      if (fits(from - away)) return from - away;
    }
  }
  return from;
}

/** Edits a header or footer, on the page that is on the screen unless told otherwise. */
export function enterRegion(region: Region, pages?: Pages, index?: number) {
  const from = index ?? useEditorBridge.getState().visiblePage?.() ?? 0;
  commit();
  const at = pages ? nearest(pages, from) : from;
  const page = pagesNow()[at];
  const kind = pages ?? page?.pages ?? "default";
  const section = page?.section ?? 0;
  const { sections } = useDocumentInfo.getState();
  // As in Word, a header that nobody has yet will be the same everywhere.
  const owner = ownerOf(sections, section, region, kind) ?? 0;
  edit({ region, pages: kind, index: at, section, owner });
  useUi.getState().setTab("region");
}

export function leaveRegion() {
  if (!useRegion.getState().active) return;
  commit();
  edit(null, true);
  const { tab, setTab } = useUi.getState();
  if (tab === "region") setTab("layout");
}

/** Whether the header that is being edited is taken over from the section before. */
export const isLinked = ({ section, owner }: RegionPlace) => section > 0 && owner < section;

/** Gives the section a header of its own, or lets it show that of the section before again. */
export function linkRegion(linked: boolean) {
  const { active } = useRegion.getState();
  if (!active || active.section === 0 || linked === isLinked(active)) return;
  const { region, pages, section, index } = active;
  const sections = currentSections();
  const shown = headersOf(sections, section);
  // Nothing to copy means nothing to show, which is also a header of its own.
  const own = findHeader(shown, region, pages) ?? { region, pages, blocks: [headerLine()] };
  const next = withOwnHeader(sections, section, active, linked ? null : { ...own });
  useRegion.setState({ read: null });
  useEditorBridge.getState().body?.commands.setSections(next);
  enterRegion(region, pages, index);
}

/** What a section looks like: its paper and all headers that it shows. */
export type Layout = Section;

/**
 * Changes the page or the headers of the selected sections. Page numbers are changed where
 * the headers of the section come from, so that they are the same as far as those go. Can
 * be undone.
 */
export function changeLayout(change: (now: Layout) => Partial<Layout>, what: "pages" | "numbers" = "pages") {
  const { body } = useEditorBridge.getState();
  if (!body || !body.state.doc.attrs.page) return;
  let sections = currentSections();
  const { active } = useRegion.getState();
  const { section } = useDocumentInfo.getState();
  const chosen = active
    ? [active.section]
    : selectedSections(sectionSpots(body.state.doc), body.state.selection);
  const targets = what === "numbers" ? [firstWithSameHeaders(sections, section)] : chosen;
  for (const i of targets) {
    const now = { page: sections[i].page, headers: headersOf(sections, i) };
    sections = withLayout(sections, i, change(now));
  }
  body.commands.setSections(sections);
}
