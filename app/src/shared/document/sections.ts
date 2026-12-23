import type { Node, ResolvedPos } from "@tiptap/pm/model";
import type { Selection } from "@tiptap/pm/state";
import type { HeaderFooter, PageSetup, Pages, Region, Section } from "../../ipc/types";
import { findHeader, REGIONS } from "./headers";

/** A section and the break that ends it. The last one has none, and is an attribute of the document. */
export interface SectionSpot extends Section {
  pos: number | null;
}

const ALL_PAGES: Pages[] = ["default", "first", "even"];

export const isSectionBreak = (node: Node) =>
  node.type.name === "opaqueBlock" && node.attrs.kind === "section";

const found = new WeakMap<Node, SectionSpot[]>();

/** The sections of a document. There is always at least one. */
export function sectionSpots(doc: Node): SectionSpot[] {
  const known = found.get(doc);
  if (known) return known;
  const { page, headers } = doc.attrs as Section;
  const spots: SectionSpot[] = [];
  doc.forEach((node, pos) => {
    if (!isSectionBreak(node)) return;
    const own = node.attrs.section as Section | null;
    spots.push({ page: own?.page ?? page, headers: own?.headers ?? [], pos });
  });
  spots.push({ page, headers: headers ?? [], pos: null });
  found.set(doc, spots);
  return spots;
}

/** Index of the section with a position. A break belongs to the section that it ends. */
export function sectionAt(spots: SectionSpot[], pos: number): number {
  return spots.findIndex((spot) => spot.pos === null || pos <= spot.pos);
}

/** Indexes of all sections that the selection touches. */
export function selectedSections(spots: SectionSpot[], { from, to }: Selection): number[] {
  const [first, last] = [sectionAt(spots, from), sectionAt(spots, to)];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** The paper around a position. Null in a header, which can be on pages of several sections. */
export function pageAround($pos: ResolvedPos): PageSetup | null {
  const doc = $pos.doc;
  if (!doc.attrs.page) return null;
  const spots = sectionSpots(doc);
  return spots[sectionAt(spots, $pos.pos)].page;
}

/** Index of the section that a header or footer comes from: this one, or one before it. */
export function ownerOf(sections: Section[], index: number, region: Region, pages: Pages): number | null {
  for (let i = Math.min(index, sections.length - 1); i >= 0; i--) {
    if (findHeader(sections[i].headers, region, pages)) return i;
  }
  return null;
}

/** All headers and footers of a section, with those it takes over from the ones before it. */
export function headersOf(sections: Section[], index: number): HeaderFooter[] {
  if (index === 0) return sections[0].headers;
  return REGIONS.flatMap((region) =>
    ALL_PAGES.flatMap((pages) => {
      const owner = ownerOf(sections, index, region, pages);
      return owner === null ? [] : [findHeader(sections[owner].headers, region, pages)!];
    }),
  );
}

/** The last section up to this one with headers of its own. Those after it show the same. */
export function firstWithSameHeaders(sections: Section[], index: number): number {
  let i = index;
  while (i > 0 && sections[i].headers.length === 0) i--;
  return i;
}

const replaced = (sections: Section[], index: number, change: Partial<Section>): Section[] =>
  sections.map((s, i) => (i === index ? { ...s, ...change } : s));

/** Puts one header or footer into a section, or takes it out. */
export function withOwnHeader(
  sections: Section[],
  index: number,
  { region, pages }: Pick<HeaderFooter, "region" | "pages">,
  next: HeaderFooter | null,
): Section[] {
  const { headers } = sections[index];
  const old = findHeader(headers, region, pages);
  if (old === next || (!old && !next)) return sections;
  const kept = next && old ? headers.map((h) => (h === old ? next : h)) : headers.filter((h) => h !== old);
  return replaced(sections, index, { headers: next && !old ? [...kept, next] : kept });
}

/**
 * Changes what a section shows. A header that it takes over changes where it comes from,
 * as in Word, and so in all sections that show it.
 */
export function withLayout(
  sections: Section[],
  index: number,
  { page, headers }: Partial<Section>,
): Section[] {
  let next = sections;
  if (page && page !== sections[index].page) next = replaced(next, index, { page });
  const before = headersOf(sections, index);
  for (const header of headers ?? []) {
    if (before.includes(header)) continue;
    const owner = ownerOf(next, index, header.region, header.pages) ?? 0;
    next = withOwnHeader(next, owner, header, header);
  }
  return next;
}

/** Whether two sections have paper of the same size, so that both fit on one page. */
export const samePaper = (a: PageSetup, b: PageSetup) => a.width === b.width && a.height === b.height;
